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

    def test_dungeon_spine_and_fallback_sit_behind_the_sanity_numbers(self):
        root = ART / 'tm_dungeon_1'
        layers = json.loads((root / 'layout.json').read_text())['layers']
        rig, = [layer for layer in layers if layer.get('effect') == 'spine']
        self.assertEqual(rig['camera'], 'right')
        self.assertLess(next(i for i, layer in enumerate(layers) if layer.get('label') == 'Terminal'), layers.index(rig))
        source = rig['spine']
        skeleton = json.loads((root / f'{source}.json').read_text())
        self.assertIn('bones', skeleton['animations'][rig['animation']])
        atlas = (root / f'{source}.atlas.txt').read_text()
        with Image.open(root / f'{source}.webp') as page:
            self.assertIn(f'size: {page.width},{page.height}', atlas)
        with Image.open(root / f'{source}-still.webp') as still:
            self.assertEqual(still.size, (rig['width'], rig['height']))
            self.assertGreater(still.getchannel('A').getbbox()[2], 300)
        self.assertEqual(rig['bounds'], [0, rig['width'], 0, rig['height']])
        self.assertGreater(rig['height'], 345.54)  # peak spoon height, beyond the setup pose

        def project(layer, x, y):
            m = layer['matrix']
            return [(m[i]*x + m[4+i]*y + m[12+i]) / (m[3]*x + m[7]*y + m[15]) for i in (0, 1)]

        # The rig uses bottom-up Spine coordinates and the HUD uses top-down pixels.
        plates = skeleton['skins'][0]['attachments']
        for key, plate in [('sanity', 'stamia_current_back_main'), ('sanityTitle', 'stamia_max_back'),
                           ('maxSanity', 'stamia_max_back')]:
            label = next(layer for layer in layers if layer.get('text') == key)
            self.assertLess(layers.index(rig), layers.index(label))
            self.assertEqual(label['color'], '#323232' if key == 'sanity' else '#ffffff')
            slot = plates[plate][plate]
            x, y = project(rig, slot['x'], rig['height'] - slot['y'])
            cx, cy = project(label, label['width']/2, label['height']/2)
            self.assertAlmostEqual(cy, y, delta=2)
            self.assertAlmostEqual(cx, x, delta=6 if key == 'sanity' else 30)

    def test_rainbow_six_panels_include_foreground_art(self):
        root = ART / 'tm_rainbowsix_1'
        layers = json.loads((root / 'layout.json').read_text())['layers']
        stripe = 'img_shop_back_move_origin'
        self.assertFalse(any(layer.get('sprite') == stripe for layer in layers))
        mask, = [layer for layer in layers if layer.get('sprite') == 'shop-clip']
        self.assertEqual([child['sprite'] for child in mask['children']], [stripe, stripe])
        self.assertTrue((root / 'shop-clip.webp').is_file())
        panels = {
            'Terminal': ('terminal_icon', 'title_terminal'),
            'Squads': ('icon_squads', 'title_squads'),
            'Operators': ('icon_operators', 'title_operators'),
            'Missions': ('icon_mission', 'title_mission'),
            'Base': ('basement_icon', 'base_new'),
        }
        for label, sprites in panels.items():
            with self.subTest(panel=label):
                panel, = [layer for layer in layers if layer.get('label') == label]
                self.assertTrue(panel['sprite'].startswith('block_sprite_'))
                with Image.open(root / (panel['sprite'] + '.webp')) as image:
                    self.assertEqual(image.size, (panel['width'], panel['height']))
                for sprite in sprites:
                    layer, = [row for row in layers if row.get('sprite') == sprite]
                    self.assertGreater(layers.index(layer), layers.index(panel))
                    self.assertEqual(layer['camera'], 'right')
                    with Image.open(root / f'{sprite}.webp') as image:
                        self.assertIsNotNone(image.getbbox())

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
