import json
import math
import sys
import unittest
from collections import Counter
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'imports'))
with patch.dict(sys.modules, export_persona_room=SimpleNamespace(web_shader=None)):
    from export_home_particles import ParticleCapacity, Room, builtin_quad, material_colors


class ParticleTests(unittest.TestCase):
    def test_full_period_wind_layer_is_a_single_particle(self):
        # bg_rogue_3 emits 1,000 times a second but allows one live wind layer.
        wind = ParticleCapacity(limit=1, period=20)
        self.assertEqual([i for i in range(20000) if wind.admit(i / 1000, 20)], [0])

    def test_later_bursts_reuse_expired_slots(self):
        burst = ParticleCapacity(limit=2, period=0)
        self.assertTrue(burst.admit(0, 1))
        self.assertTrue(burst.admit(0, 2))
        self.assertFalse(burst.admit(.5, 1))
        self.assertTrue(burst.admit(1, .5))
        self.assertTrue(burst.admit(2, 1))
        self.assertTrue(burst.admit(2, 1))

    def test_overlap_across_cycles_and_repeat_boundary(self):
        # Two four-second generations in one eight-second track period.
        looping = ParticleCapacity(limit=2, period=8)
        self.assertTrue(looping.admit(0, 5))
        self.assertTrue(looping.admit(4, 5))
        self.assertFalse(looping.admit(4, 1))
        # The previous generation is still alive at zero. Another wrapped
        # particle would exceed capacity, but an exact boundary death fits.
        self.assertFalse(looping.admit(6, 3))
        self.assertTrue(looping.admit(6, 2))

    def test_only_unassigned_materials_are_skipped(self):
        room = Room.__new__(Room)
        room.width, room.height = 100, 100
        room.report, room.sources = Counter(), {}
        room.textures, room.shaders, room.materials = [], [], []
        room.resolve = lambda owner, ref: None
        emitter = SimpleNamespace(read_typetree=lambda: dict(
            EmissionModule=dict(enabled=True, m_Bursts=[], rateOverTime=dict(scalar=1, minMaxState=0)),
            lengthInSec=1, randomSeed=1))

        def renderer(path):
            return SimpleNamespace(read_typetree=lambda: dict(m_Enabled=True, m_Materials=[dict(m_PathID=path)]))

        room.emitters = lambda: [(emitter, renderer(path), None, None, None, None, 0, name)
                                 for path, name in [(0, 'glitch01'), (1, 'unresolved')]]
        room.export('room', 100, set())
        self.assertEqual(room.report, {'unresolved: missing main texture': 1})

    def test_builtin_quad_preserves_aspect_and_uvs(self):
        files = [SimpleNamespace(name='CAB-external'), SimpleNamespace(name='unity default resources')]
        renderer = SimpleNamespace(assets_file=SimpleNamespace(externals=files))
        scale = (2, 8, 1)
        mesh = builtin_quad(renderer, dict(m_FileID=2, m_PathID=10210), scale)
        self.assertEqual(len(mesh), 30)
        self.assertEqual(mesh[:10], [-.125, -.5, 0, 0, 0, -.125, .5, 0, 0, 1])
        for file, path in [(0, 10210), (1, 10210), (2, 10211)]:
            self.assertIsNone(builtin_quad(renderer, dict(m_FileID=file, m_PathID=path), scale))

    def test_unused_infinite_camera_fade_only(self):
        fade = '_CameraFadeParams'
        colors = [(fade, dict(r=0, g=math.inf, b=0, a=0))]
        shader = dict(vertex='', fragment='')
        self.assertEqual(dict(material_colors(colors, shader)), {})
        for stage in shader:
            with self.assertRaises(ValueError):
                json.dumps(dict(material_colors(colors, {**shader, stage: fade})), allow_nan=False)
        with self.assertRaises(ValueError):
            json.dumps(dict(material_colors([('_Other', colors[0][1])], shader)), allow_nan=False)


if __name__ == '__main__':
    unittest.main()
