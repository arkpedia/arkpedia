import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'imports'))
# Geometry needs neither the Persona room shader reader nor its UnityPy dependencies.
with patch.dict(sys.modules, export_persona_room=SimpleNamespace(web_shader=None)):
    from export_home_preview import Rect, button_image_rect


class ButtonImageTests(unittest.TestCase):
    def test_global_rogue_backgrounds_stretch_to_slot(self):
        # tm_rogue_5 Terminal and Base have both positive and negative size deltas.
        for size, offset, delta, expected in [
            ((824, 227), (0, 5), (8, 9), (832, 236)),
            ((280, 141), (2.5, 4.5), (-8, 7), (272, 148)),
        ]:
            with self.subTest(size=size):
                slot = Rect(center=(66, -2, 0), size=size)
                image = dict(pos=dict(zip('xy', offset)), size=dict(zip('xy', delta)))
                rect = button_image_rect(slot, image, stretch=True)
                self.assertEqual(rect.size, expected)
                self.assertEqual(rect.point((0, 0, 0)), (66 + offset[0], -2 + offset[1], 0))

    def test_foreground_keeps_absolute_size(self):
        slot = Rect(size=(824, 227))
        image = dict(pos=dict(x=1, y=2), size=dict(x=120, y=50))
        self.assertEqual(button_image_rect(slot, image), Rect(slot, (1, 2, 0), (120, 50)))


if __name__ == '__main__':
    unittest.main()
