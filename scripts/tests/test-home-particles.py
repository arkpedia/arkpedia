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
    from export_home_particles import Room, builtin_quad, material_colors


class ParticleTests(unittest.TestCase):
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
