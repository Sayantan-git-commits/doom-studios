import base64
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image, ImageDraw
import numpy as np
from component_extraction import extract_components
from background_inpaint import inpaint
import background_inpaint


def fill_white(image, mask):
    pixels = np.array(image.convert('RGB'))
    pixels[mask] = 255
    return Image.fromarray(pixels)


class ComponentTests(unittest.TestCase):
    def test_separates_text_and_disconnected_foreground_and_fills_background(self):
        source = Image.new('RGB', (100, 100), 'white')
        draw = ImageDraw.Draw(source)
        draw.rectangle((8, 8, 24, 24), fill='red')
        draw.rectangle((70, 70, 85, 85), fill='blue')
        draw.rectangle((40, 35, 60, 40), fill='black')
        foreground = Image.new('RGBA', source.size)
        fg = ImageDraw.Draw(foreground)
        fg.rectangle((8, 8, 24, 24), fill=(255, 0, 0, 255))
        fg.rectangle((70, 70, 85, 85), fill=(0, 0, 255, 255))
        result = extract_components(source, foreground, [{'x': 40, 'y': 35, 'w': 21, 'h': 6, 'text': 'Text'}], inpainter=fill_white)
        parts = result['components']
        self.assertEqual([p['kind'] for p in parts].count('foreground'), 2)
        self.assertEqual(parts[-1]['kind'], 'text')
        self.assertEqual(parts[-1]['color'], '#000000')
        red = next(p for p in parts if p['kind'] == 'foreground' and p['x'] < 8)
        cutout = Image.open(io.BytesIO(base64.b64decode(red['src']))).convert('RGBA')
        self.assertEqual(cutout.getpixel((10-red['x'], 10-red['y'])), (255, 0, 0, 255))
        background = Image.open(io.BytesIO(base64.b64decode(result['background'])))
        self.assertEqual(background.getpixel((10, 10)), (255, 255, 255))
        self.assertEqual(background.getpixel((45, 36)), (255, 255, 255))

    def test_empty_mask_and_no_text_preserves_original(self):
        source = Image.new('RGB', (20, 20), (12, 45, 67))
        result = extract_components(source, Image.new('RGBA', source.size), [], inpainter=fill_white)
        self.assertEqual(result['components'], [])
        background = Image.open(io.BytesIO(base64.b64decode(result['background'])))
        self.assertEqual(background.getpixel((4, 4)), (12, 45, 67))

    def test_colored_text_is_sampled_from_source(self):
        source = Image.new('RGB', (40, 30), 'white')
        ImageDraw.Draw(source).rectangle((12, 12, 25, 17), fill=(180, 20, 30))
        result = extract_components(source, Image.new('RGBA', source.size),
                                    [{'x': 10, 'y': 10, 'w': 18, 'h': 10, 'text': 'Red'}], inpainter=fill_white)
        self.assertEqual(result['components'][0]['color'], '#b4141e')

    def test_shadow_margin_is_reconstructed_and_moves_with_object(self):
        source = Image.new('RGB', (100, 100), 'white')
        ImageDraw.Draw(source).rectangle((30, 30, 50, 50), fill='red')
        ImageDraw.Draw(source).rectangle((51, 30, 55, 50), fill=(170, 170, 170))
        foreground = Image.new('RGBA', source.size)
        ImageDraw.Draw(foreground).rectangle((30, 30, 50, 50), fill=(255, 0, 0, 255))
        result = extract_components(source, foreground, [], inpainter=fill_white)
        background = Image.open(io.BytesIO(base64.b64decode(result['background'])))
        self.assertEqual(background.getpixel((54, 40)), (255, 255, 255))
        part = result['components'][0]
        cutout = Image.open(io.BytesIO(base64.b64decode(part['src']))).convert('RGBA')
        composed = Image.new('RGBA', cutout.size, 'white')
        composed.alpha_composite(cutout)
        self.assertEqual(composed.getpixel((54-part['x'], 40-part['y'])), (170, 170, 170, 255))
        self.assertLess(cutout.getpixel((54-part['x'], 40-part['y']))[3], 255)

    def test_enclosed_mask_holes_do_not_leave_object_fragments_on_background(self):
        source = Image.new('RGB', (100, 100), 'white')
        ImageDraw.Draw(source).rectangle((30, 30, 70, 70), fill='red')
        foreground = Image.new('RGBA', source.size)
        ImageDraw.Draw(foreground).rectangle((30, 30, 70, 70), outline=(255, 0, 0, 255), width=3)
        result = extract_components(source, foreground, [], inpainter=fill_white)
        background = Image.open(io.BytesIO(base64.b64decode(result['background'])))
        self.assertEqual(background.getpixel((50, 50)), (255, 255, 255))
        part = result['components'][0]
        cutout = Image.open(io.BytesIO(base64.b64decode(part['src']))).convert('RGBA')
        self.assertEqual(cutout.getpixel((50-part['x'], 50-part['y'])), (255, 0, 0, 255))

    def test_inpainting_keeps_unmasked_pixels_and_refuses_full_mask(self):
        class FakeSession:
            def run(self, outputs, inputs):
                self.inputs = inputs
                return [np.full((1, 3, 512, 512), 80, dtype=np.float32)]
        session = FakeSession()
        source = Image.new('RGB', (80, 40), (10, 20, 30))
        mask = np.zeros((40, 80), dtype=bool)
        mask[10:20, 20:40] = True
        result = inpaint(source, mask, session=session)
        self.assertEqual(result.size, source.size)
        self.assertEqual(result.getpixel((0, 0)), (10, 20, 30))
        self.assertEqual(result.getpixel((25, 15)), (10, 20, 30))
        self.assertFalse(hasattr(session, 'inputs'), 'flat background should not need the model')
        with self.assertRaises(ValueError):
            inpaint(source, np.ones((40, 80), dtype=bool), session=session)

    def test_patterned_background_uses_model_and_preserves_unmasked_pixels(self):
        class FakeSession:
            def run(self, outputs, inputs):
                self.inputs = inputs
                return [np.full((1, 3, 512, 512), 80, dtype=np.float32)]
        session = FakeSession()
        pixels = np.zeros((40, 80, 3), dtype=np.uint8)
        pixels[:, ::2] = (180, 100, 20)
        pixels[:, 1::2] = (10, 30, 70)
        source = Image.fromarray(pixels)
        mask = np.zeros((40, 80), dtype=bool)
        mask[10:30, 20:60] = True
        result = inpaint(source, mask, session=session)
        self.assertTrue(hasattr(session, 'inputs'))
        self.assertEqual(result.getpixel((0, 0)), (180, 100, 20))
        self.assertEqual(result.getpixel((30, 20)), (80, 80, 80))

    def test_missing_and_corrupt_model_do_not_silently_fall_back(self):
        with tempfile.TemporaryDirectory() as directory:
            model = Path(directory) / 'model.onnx'
            with patch.object(background_inpaint, 'MODEL', model), patch.object(background_inpaint, '_session', None):
                with self.assertRaisesRegex(RuntimeError, 'missing'):
                    background_inpaint.get_session()
                model.write_bytes(b'not the model')
                with self.assertRaisesRegex(RuntimeError, 'integrity'):
                    background_inpaint.get_session()

    def test_matched_library_shape_is_a_separate_editable_component(self):
        source = Image.new('RGB', (300, 300), 'white')
        ImageDraw.Draw(source).rectangle((25, 25, 65, 55), fill=(210, 25, 35))
        source.putpixel((24, 40), (255, 235, 235))  # faint antialiased edge
        result = extract_components(source, Image.new('RGBA', source.size), [], inpainter=fill_white)
        shapes = [part for part in result['components'] if part['kind'] == 'shape']
        self.assertEqual(len(shapes), 1)
        self.assertEqual(shapes[0]['shape'], 'rectangle')
        self.assertEqual(shapes[0]['color'], '#d21923')
        background = Image.open(io.BytesIO(base64.b64decode(result['background'])))
        self.assertEqual(background.getpixel((40, 40)), (255, 255, 255))
        self.assertEqual(background.getpixel((24, 40)), (255, 255, 255))
        preview = Image.open(io.BytesIO(base64.b64decode(shapes[0]['src']))).convert('RGBA')
        composed = Image.new('RGBA', preview.size, 'white')
        composed.alpha_composite(preview)
        self.assertEqual(composed.getpixel((24-shapes[0]['x'], 40-shapes[0]['y'])), (255, 235, 235, 255))

    def test_transparent_input_remains_transparent_when_layers_are_composed(self):
        source = Image.new('RGBA', (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(source).rectangle((30, 30, 60, 60), fill=(20, 90, 210, 150))
        result = extract_components(source, Image.new('RGBA', source.size), [], inpainter=fill_white)
        composite = Image.open(io.BytesIO(base64.b64decode(result['background']))).convert('RGBA')
        self.assertEqual(composite.getpixel((0, 0))[3], 0)
        for part in result['components']:
            layer = Image.open(io.BytesIO(base64.b64decode(part['src']))).convert('RGBA')
            composite.alpha_composite(layer, (part['x'], part['y']))
        self.assertTrue(np.array_equal(np.asarray(composite), np.asarray(source)))

    def test_mostly_opaque_poster_has_filled_background_under_object(self):
        source = Image.new('RGBA', (100, 100), (255, 255, 255, 255))
        ImageDraw.Draw(source).rectangle((30, 30, 60, 60), fill=(20, 90, 210, 180))
        foreground = Image.new('RGBA', source.size)
        ImageDraw.Draw(foreground).rectangle((30, 30, 60, 60), fill=(20, 90, 210, 255))
        result = extract_components(source, foreground, [], inpainter=fill_white)
        background = Image.open(io.BytesIO(base64.b64decode(result['background']))).convert('RGBA')
        self.assertEqual(background.getpixel((45, 45)), (255, 255, 255, 255))
        part = next(part for part in result['components'] if part['kind'] == 'foreground')
        layer = Image.open(io.BytesIO(base64.b64decode(part['src']))).convert('RGBA')
        self.assertEqual(layer.getpixel((45-part['x'], 45-part['y']))[3], 180)

    def test_extracts_container_box_under_floating_text(self):
        source = Image.new('RGB', (300, 300), '#f5f5f5')
        draw = ImageDraw.Draw(source)
        draw.rounded_rectangle((30, 50, 270, 160), radius=12, fill=(36, 85, 232))
        draw.rectangle((50, 80, 200, 100), fill=(255, 255, 255))
        foreground = Image.new('RGBA', source.size)
        result = extract_components(source, foreground, [{'x': 50, 'y': 80, 'w': 150, 'h': 20, 'text': 'Card Headline'}], inpainter=fill_white)
        shapes = [p for p in result['components'] if p['kind'] == 'shape']
        self.assertTrue(len(shapes) >= 1)
        card = shapes[0]
        self.assertEqual(card['shape'], 'rounded')
        self.assertEqual(card['color'], '#2455e8')
        self.assertTrue(card['w'] >= 200)


if __name__ == '__main__':
    unittest.main()
