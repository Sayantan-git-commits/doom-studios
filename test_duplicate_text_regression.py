import unittest
import numpy as np
from PIL import Image, ImageDraw
import io, base64

from component_extraction import extract_components
from background_inpaint import inpaint

def mock_inpainter(image, mask):
    pixels = np.array(image.convert('RGB'))
    pixels[mask] = (240, 240, 240)
    return Image.fromarray(pixels)

class DuplicateTextRegressionTests(unittest.TestCase):
    def test_text_is_inpainted_from_non_smooth_background(self):
        # Create an image with high-frequency texture (noise) so detect_background returns None
        w, h = 200, 200
        rng = np.random.default_rng(42)
        pattern = rng.integers(50, 180, (h, w, 3), dtype=np.uint8)
        source = Image.fromarray(pattern, 'RGB')
        draw = ImageDraw.Draw(source)
        # Bold yellow text line in the middle
        draw.text((40, 80), "DUPLICATE HEADLINE", fill=(255, 255, 0))
        lines = [{'x': 40, 'y': 80, 'w': 120, 'h': 20, 'text': 'DUPLICATE HEADLINE'}]
        foreground = Image.new('RGBA', (w, h), (0, 0, 0, 0))

        inpainted_mask = []
        def capturing_inpainter(image, mask):
            inpainted_mask.append(mask.copy())
            return mock_inpainter(image, mask)

        result = extract_components(source, foreground, lines, inpainter=capturing_inpainter)

        # 1. Ensure inpainter was called and mask covers the text
        self.assertTrue(len(inpainted_mask) > 0, "Inpainter must be called to reconstruct background")
        text_center = inpainted_mask[0][90, 80]
        self.assertTrue(text_center, "Text center must be masked in the inpainter")

        # 2. Check the reconstructed background
        bg_bytes = base64.b64decode(result['background'])
        bg_img = Image.open(io.BytesIO(bg_bytes)).convert('RGB')
        bg_pixels = np.array(bg_img)

        # Ensure the yellow text (255, 255, 0) is completely gone from the background
        yellow_diff = np.max(np.abs(bg_pixels[80:100, 40:160].astype(int) - np.array([255, 255, 0])), axis=2)
        self.assertTrue(np.all(yellow_diff > 20), "Yellow text must be completely eliminated from reconstructed background")

    def test_multi_word_disclaimer_is_not_classified_as_logo_cutout(self):
        from logo_detection import find_logo_regions
        pixels = np.zeros((400, 400, 3), dtype=np.uint8)
        lines = [
            {'x': 50, 'y': 320, 'w': 280, 'h': 20, 'text': 'Sources: NSE close snapshot; Upstox opening report.'}
        ]
        logos, editable_lines = find_logo_regions(pixels, lines)
        self.assertEqual(len(logos), 0, "Long sentence mentioning a brand must not be extracted as a logo cutout")
        self.assertEqual(len(editable_lines), 1, "Sentence must remain an editable text line")

if __name__ == '__main__':
    unittest.main()
