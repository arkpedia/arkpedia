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

    def test_red_velvet_tv_and_deck_are_anchored_to_terminal(self):
        layers = json.loads((ART / 'tm_redvelvet_1/layout.json').read_text())['layers']

        def project(layer, x, y):
            m = layer['matrix']
            return [(m[i]*x + m[4+i]*y + m[12+i]) / (m[3]*x + m[7]*y + m[15]) for i in (0, 1)]

        terminal, = [layer for layer in layers if layer.get('sprite') == 'bg_terminal']
        # Client prefab_panel_ap is centered in the 277 x 168 top-left
        # slot, not at its origin. Its root offset is (-42.6, 4.3), and
        # group_tv adds (36, 0). Check centers in Terminal's 828 x 236
        # plane so a translated but internally aligned group still fails.
        centers = {
            'tv_back': (130, 102), 'tv': (129, 104),
            'tv_frame': (128, 62), 'sanity': (128, 62),
            'matte_sanity': (123, 175), 'deco_sanity': (125, 186),
            'sanityTitle': (70, 164), 'maxSanity': (172, 164),
            'plus_circle': (-12, 104), 'icon_plus': (-12, 104),
            'bg_current': (313, 183), 'progress': (538, 183),
            'money_icon': (61, -41), 'lmd': (144, -41),
        }
        for name, point in centers.items():
            with self.subTest(layer=name):
                layer, = [row for row in layers if (row.get('sprite') or row.get('text')) == name]
                self.assertEqual(layer['camera'], 'right')
                actual = project(layer, layer['width']/2, layer['height']/2)
                for observed, expected in zip(actual, project(terminal, *point)):
                    self.assertAlmostEqual(observed, expected, delta=1)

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

    def test_all_theme_panels_have_visible_art_and_their_own_foregrounds(self):
        # Single-image buttons already include their captions. Composite panels
        # must also have the foregrounds from their own idle prefab, after the
        # backing image and before the next panel, including masked children.
        labels = 'Terminal Squads Operators Store Recruit Headhunt Missions Base Inventory Friends Archives'.split()
        single = {'tm_arcade_1', 'tm_kaltsit_1', 'tm_mainline_1', 'tm_rhodes_day', 'tm_rhodes_night',
                  'tm_rogue_3', 'tm_rogue_4', 'tm_rogue_5'}
        # The single-image themes use these client spellings. Reject a
        # substituted backing plate even when its alpha and label look valid.
        complete = {
            'Terminal': {'btn_battle'}, 'Squads': {'btn_squad'}, 'Operators': {'btn_char_repo'},
            'Store': {'btn_shop'}, 'Recruit': {'btn_recruit_normal', 'img_recruit_normal', 'btn_normal_recruit'},
            'Headhunt': {'btn_recruit_advance', 'btn_recruit_advanced', 'img_recruit_advance', 'btn_advance_recruit'},
            'Missions': {'btn_mission'}, 'Base': {'btn_building'}, 'Inventory': {'btn_inventory', 'btn_invectory'},
            'Friends': {'btn_friend'}, 'Archives': {'btn_handbook', 'btn_handlbook'},
        }
        foregrounds = {
            'tm_avemujica_1': dict(Squads='deco_chess ring_squad fx_star', Operators='deco_squad_2 ring_squad fx_star',
                                   Missions='deco_mission fx_star2', Base='fx_star2'),
            'tm_dungeon_1': dict(Store='btn_shop_title'),
            'tm_hunter_1': dict(Terminal='btn_battle', Squads='btn_squad squad_icon_tent',
                                Operators='btn_char_repo char_repo_bag', Store='btn_shop_icon_1',
                                Missions='btn_mission mission_icon_grass_book', Base='btn_building building_icon_fire'),
            'tm_lonetrail_1': dict(Terminal='btn_battle_title_day', Squads='btn_squad_day_front',
                                   Operators='btn_char_repo_day_front', Store='btn_shop_day_front',
                                   Missions='btn_mission_day_front', Base='btn_building_day_front'),
            'tm_p3r_1': dict(Squads='squad_title', Operators='operator_title', Store='text_shop',
                             Missions='mission_title', Base='building_title', Inventory='inventory_title',
                             Friends='friend_title', Archives='handbook_title'),
            'tm_rainbowsix_1': dict(Terminal='terminal_icon title_terminal', Squads='icon_squads title_squads',
                                    Operators='icon_operators title_operators', Store='btn_store',
                                    Recruit='btn_recuit', Headhunt='btn_headhunt',
                                    Missions='icon_mission title_mission', Base='basement_icon base_new'),
            'tm_redvelvet_1': dict(Terminal='terminal_t terminal_e terminal_r terminal_m terminal_i terminal_n terminal_a terminal_l',
                                   Squads='squad_s1 squad_q squad_u squad_a squad_d squad_s2',
                                   Operators='operator_o1 operator_p operator_e operator_ra operator_t operator_o2 operator_r',
                                   Store='btn_shop_title store_s store_t store_o store_r store_e',
                                   Missions='mission_m mission_i1 mission_s1 mission_s2 mission_i2 mission_o mission_n',
                                   Base='base_b base_a base_s base_e'),
            'tm_sanrio_1': dict(Terminal='text_terminal', Squads='text_squad char_03', Operators='text_char_repo char_04',
                                Store='text_store_en', Recruit='btn_recruit_normal', Headhunt='btn_recruit_advance',
                                Missions='text_mission char_05', Base='text_building char_06', Inventory='text_inventory'),
            'tm_sui_1': dict(Squads='deco_squad', Operators='deco_repo', Missions='deco_mission deco_mission_2',
                             Base='deco_building'),
            'tm_volcano_1': dict(Terminal='battle_title_terminal_day', Squads='btn_squad_text',
                                 Operators='btn_char_repo_text', Store='img_car_front',
                                 Missions='btn_mission_text', Base='btn_building_text'),
        }

        def sprites(layer):
            # A mask or a transparent parent is not visible artwork.
            if layer.get('opacity', 1) <= 0 or min(layer['width'], layer['height']) <= 0:
                return
            if 'children' in layer:
                for child in layer['children']:
                    yield from sprites(child)
            elif layer.get('sprite'):
                yield layer['sprite']

        self.assertEqual({f.parent.name for f in ART.glob('tm_*/layout.json')}, single | set(foregrounds))
        for theme in sorted(single | set(foregrounds)):
            root = ART / theme
            layers = json.loads((root / 'layout.json').read_text())['layers']
            for label in labels:
                with self.subTest(theme=theme, panel=label):
                    start, = [i for i, row in enumerate(layers) if row.get('label') == label]
                    panel = layers[start]
                    self.assertEqual(panel['camera'], 'left' if label in ('Friends', 'Archives') else 'right')
                    self.assertIn(panel.get('sprite'), list(sprites(panel)))
                    if theme in single:
                        self.assertIn(panel['sprite'], complete[label])
                    self.assertGreater(min(panel['width'], panel['height']), 0)
                    after = set()
                    for layer in layers[start+1:]:
                        if layer.get('label') in labels:
                            break
                        if layer.get('camera') == panel['camera']:
                            after.update(sprites(layer))
                    required = set(foregrounds.get(theme, {}).get(label, '').split())
                    self.assertFalse(required - after, required - after)
                    for name in required | {panel['sprite']}:
                        with Image.open(root / f'{name}.webp') as image:
                            self.assertIsNotNone(image.convert('RGBA').getchannel('A').getbbox(), name)

    def test_profile_tints_and_sui_effect_inputs(self):
        for theme in ('tm_rhodes_day', 'tm_rhodes_night', 'tm_mainline_1', 'tm_rogue_3'):
            layers = json.loads((ART / theme / 'layout.json').read_text())['layers']
            icon, = [row for row in layers if row.get('sprite') == 'icon_rhodes_787878']
            self.assertAlmostEqual(icon['opacity'], 187 / 255, places=3)
            self.assertTrue((ART / theme / 'icon_rhodes_787878.webp').is_file())
        layout = (ART / 'tm_sui_1/layout.json').read_text()
        for shader_input in ('mask_circle', 'fx_deco_', 'brain_above_add_'):
            self.assertNotIn(shader_input, layout)
        self.assertIn('brain_bg', layout)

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
