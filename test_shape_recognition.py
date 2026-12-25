import unittest
import numpy as np
from PIL import Image, ImageDraw
from shape_recognition import find_shapes


class ShapeRecognitionTests(unittest.TestCase):
    def test_large_library_circle_is_not_rounded_card(self):
        image = Image.new('RGB', (500, 500), '#b5b5b5')
        ImageDraw.Draw(image).ellipse((30, 30, 470, 470), fill='#e4b332')
        shapes = find_shapes(np.asarray(image), np.zeros((500, 500), dtype=bool))
        self.assertEqual(len(shapes), 1)
        self.assertEqual(shapes[0]['shape'], 'circle')
        self.assertEqual(shapes[0]['color'], '#e4b332')

    def test_recognizes_isolated_shapes_and_uses_source_color(self):
        image = Image.new('RGB', (300, 300), 'white')
        draw = ImageDraw.Draw(image)
        draw.rectangle((25, 25, 65, 55), fill=(210, 25, 35))
        draw.ellipse((120, 120, 165, 165), fill=(12, 80, 210))
        shapes = find_shapes(np.asarray(image), np.zeros((300, 300), dtype=bool))
        self.assertEqual({s['shape'] for s in shapes}, {'rectangle', 'circle'})
        self.assertEqual(next(s['color'] for s in shapes if s['shape'] == 'rectangle'), '#d21923')

    def test_excluded_content_is_not_converted_to_a_shape(self):
        image = Image.new('RGB', (300, 300), 'white')
        ImageDraw.Draw(image).rectangle((25, 25, 65, 55), fill='red')
        excluded = np.zeros((300, 300), dtype=bool)
        excluded[24:57, 24:67] = True
        self.assertEqual(find_shapes(np.asarray(image), excluded), [])

    def test_unmatched_symmetric_star_produces_custom_vector_geometry(self):
        image = Image.new('RGB', (300, 300), 'white')
        points = [(120,70),(124,84),(136,84),(126,91),(130,104),(120,97),
                  (110,104),(114,91),(104,84),(116,84)]
        ImageDraw.Draw(image).polygon(points, fill=(220, 130, 20))
        shapes = find_shapes(np.asarray(image), np.zeros((300, 300), dtype=bool))
        self.assertEqual(len(shapes), 1)
        self.assertEqual(shapes[0]['shape'], 'custom-mask')
        self.assertGreater(len(shapes[0]['runs']), 1)
        self.assertEqual(shapes[0]['color'], '#dc8214')

    def test_patterned_background_is_not_falsely_rebuilt(self):
        pixels = np.zeros((300, 300, 3), dtype=np.uint8)
        pixels[:, ::2] = (0, 0, 0)
        pixels[:, 1::2] = (255, 255, 255)
        self.assertEqual(find_shapes(pixels, np.zeros((300, 300), dtype=bool)), [])


if __name__ == '__main__':
    unittest.main()
