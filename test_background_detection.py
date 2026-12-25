import base64
import io
import unittest
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from component_extraction import extract_components
from background_detection import detect_background
from smooth_components import extract_smooth
from component_extraction import encode_png


def decode(value):
    return Image.open(io.BytesIO(base64.b64decode(value))).convert('RGBA')


def analyze(image, lines=()):
    return extract_components(image, Image.new('RGBA', image.size), lines)


class BackgroundDetectionTests(unittest.TestCase):
    def test_large_circle_does_not_tint_gray_background(self):
        image = Image.new('RGB', (500, 500), '#b5b5b5')
        draw = ImageDraw.Draw(image)
        draw.ellipse((30, 30, 470, 470), fill='#e4b332')
        # The circle covers >60%; the gray remains visible at distributed edges.
        pixels = np.asarray(image)
        found = detect_background(pixels, np.zeros((500, 500), dtype=bool))
        self.assertIsNotNone(found)
        self.assertEqual(found[2]['color'], '#b5b5b5')
        self.assertTrue(np.all(found[0] == (181, 181, 181)))

    def test_colored_decorations_next_to_greetings_are_not_logos(self):
        from logo_detection import find_logo_regions, brand_name
        image = Image.new('RGB', (500, 500), '#b5b5b5')
        ImageDraw.Draw(image).polygon([(25, 50), (45, 20), (65, 50)], fill='#e83838')
        lines = [{'text': 'Happy Diwali', 'x': 72, 'y': 25, 'w': 90, 'h': 15},
                 {'text': 'DOOM', 'x': 200, 'y': 400, 'w': 70, 'h': 20}]
        logos, editable = find_logo_regions(np.asarray(image), lines)
        self.assertEqual(logos, [])
        self.assertEqual(editable, lines)
        self.assertEqual(brand_name('metadata'), '')

    def test_sixty_tiny_details_are_separate_and_leave_no_ghosts(self):
        image = Image.new('RGB', (400, 400), '#def3e8')
        draw = ImageDraw.Draw(image)
        for i in range(60):
            x, y = 20+(i%10)*35, 40+(i//10)*50
            draw.rectangle((x, y, x+2, y+2), fill='#356a9f')
        result = analyze(image)
        self.assertEqual(len(result['components']), 60)
        self.assertEqual(result['backgroundInfo']['color'], '#def3e8')
        self.assertTrue(np.all(np.asarray(decode(result['background']))[:, :, :3] == (222, 243, 232)))
        composed = decode(result['background'])
        for part in result['components']:
            composed.alpha_composite(decode(part['src']), (part['x'], part['y']))
        self.assertLessEqual(np.abs(np.asarray(composed)[:, :, :3].astype(int)-np.asarray(image)).max(), 1)

    def test_gradient_and_wide_soft_shadow_are_restored_without_noise(self):
        yy, xx = np.mgrid[:240, :320]
        bg = np.stack((220+xx*.08, 230-yy*.08, 245-xx*.1), axis=2).astype('uint8')
        image = Image.fromarray(bg).convert('RGBA')
        shadow = Image.new('RGBA', image.size)
        ImageDraw.Draw(shadow).rectangle((105, 85, 175, 155), fill=(0, 0, 0, 100))
        image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(12)))
        ImageDraw.Draw(image).rectangle((90, 70, 150, 130), fill='#d02060')
        result = analyze(image)
        restored = np.asarray(decode(result['background']))[:, :, :3]
        self.assertEqual(result['backgroundInfo']['kind'], 'gradient')
        self.assertLessEqual(np.abs(restored.astype(int)-bg).max(), 3)
        composed = decode(result['background'])
        for part in result['components']:
            composed.alpha_composite(decode(part['src']), (part['x'], part['y']))
        self.assertLessEqual(np.abs(np.asarray(composed).astype(int)-np.asarray(image)).max(), 1)

    def test_logo_lettering_stays_in_one_picture_and_body_text_is_editable(self):
        image = Image.new('RGB', (500, 500), 'white')
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((20, 20, 65, 65), radius=8, fill='#2244dd')
        draw.text((27, 36), 'AM', fill='white')
        draw.text((75, 30), 'DOOM', fill='black')
        draw.text((100, 200), 'Editable headline', fill='black')
        lines = [{'text': 'AM', 'x': 27, 'y': 36, 'w': 18, 'h': 10},
                 {'text': 'DOOM', 'x': 75, 'y': 30, 'w': 35, 'h': 10},
                 {'text': 'Editable headline', 'x': 100, 'y': 200, 'w': 100, 'h': 12}]
        result = analyze(image, lines)
        logos = [p for p in result['components'] if p.get('role') == 'logo']
        self.assertEqual(len(logos), 1)
        self.assertEqual(logos[0]['kind'], 'foreground')
        self.assertEqual([p['text'] for p in result['components'] if p['kind'] == 'text'], ['Editable headline'])
        self.assertGreaterEqual(logos[0]['x']+logos[0]['w'], 110)

    def test_pattern_is_not_flattened_into_a_solid_background(self):
        pixels = np.zeros((320, 320, 3), dtype=np.uint8)
        pixels[:, ::2] = (40, 90, 120)
        pixels[:, 1::2] = (190, 130, 60)
        self.assertIsNone(detect_background(pixels, np.zeros((320, 320), dtype=bool)))

    def test_excess_details_are_grouped_without_losing_pixels(self):
        image = Image.new('RGB', (400, 400), 'white')
        draw = ImageDraw.Draw(image)
        for i in range(160):
            x, y = 5+(i%16)*24, 5+(i//16)*35
            draw.rectangle((x, y, x+2, y+2), fill='black')
        result = analyze(image)
        self.assertLessEqual(len(result['components']), 148)
        grouped = [part for part in result['components'] if part.get('grouped')]
        self.assertEqual(len(grouped), 1)
        self.assertGreater(grouped[0]['detailCount'], 1)
        composed = decode(result['background'])
        for part in result['components']:
            composed.alpha_composite(decode(part['src']), (part['x'], part['y']))
        self.assertLessEqual(np.abs(np.asarray(composed)[:, :, :3].astype(int)-np.asarray(image)).max(), 1)

    def test_grouping_when_all_slots_are_already_occupied(self):
        pixels = np.full((40, 40, 3), 255, dtype=np.uint8)
        pixels[4:8, 4:8] = 0
        pixels[25:29, 25:29] = 0
        background = np.full_like(pixels, 255)
        residual = np.max(np.abs(pixels.astype(float)-background), axis=2)
        reserved = np.zeros((40, 40), dtype=bool)
        reserved[4:8, 4:8] = True
        result = extract_smooth(pixels, (background, residual, {'kind': 'solid'}),
                               [{'kind': 'foreground', 'name': 'Known region', 'x': 4, 'y': 4, 'w': 4, 'h': 4}],
                               reserved, encode_png, 1)
        self.assertEqual(len(result['components']), 1)
        self.assertTrue(result['components'][0]['grouped'])
        composed = decode(result['background'])
        part = result['components'][0]
        composed.alpha_composite(decode(part['src']), (part['x'], part['y']))
        self.assertLessEqual(np.abs(np.asarray(composed)[:, :, :3].astype(int)-pixels).max(), 1)


if __name__ == '__main__':
    unittest.main()
