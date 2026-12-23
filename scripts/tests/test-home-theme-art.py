import json
from pathlib import Path
import unittest

from PIL import Image

ART = Path(__file__).parents[2] / 'public/event-preview'


class HomeThemeArtTests(unittest.TestCase):
    def test_theme_preview_strips(self):
        # The client also contains square art-magazine emblems with identical names.
        # Neither those nor individual HUD buttons should appear in the picker.
        strips = set()
        for path in ART.glob('tm_*/preview.webp'):
            folder = path.parent
            with self.subTest(theme=folder.name):
                with Image.open(path) as image:
                    self.assertEqual(image.size, (341, 114))
                    self.assertIsNotNone(image.getbbox())
                    pixels = image.convert('RGBA').tobytes()
                    self.assertFalse(pixels in strips, folder.name)
                    strips.add(pixels)
        self.assertGreaterEqual(len(strips), 18)

    def test_sanrio_tiles_are_clipped(self):
        layers = json.loads((ART / 'tm_sanrio_1/layout.json').read_text())['layers']
        patterns = {'bg_tile', 'recruit_tile'}
        self.assertFalse(any(layer.get('sprite') in patterns for layer in layers))
        clipped = [child['sprite'] for layer in layers if layer.get('sprite') == 'white_blank'
                   for child in layer.get('children', []) if child.get('sprite') in patterns]
        self.assertCountEqual(clipped, ['bg_tile'] * 4 + ['recruit_tile'])
        self.assertTrue(any(layer.get('label') == 'Store' for layer in layers))


if __name__ == '__main__':
    unittest.main()
