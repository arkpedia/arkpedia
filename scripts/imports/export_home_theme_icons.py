"""Extract the game's UI_HOMETHEME_PREVIEW strips from the same common.ab as each layout.

Run with one or more unpacked arts/ui/hometheme/common.ab paths. Original releases:
Global 26-12-16-05-34-31_3914a8 and CN 26-11-13-06-37-23-89286612 (Persona, Theatre).
Only layouts with matching checksums are touched. The container path matters because
art-magazine emblems share the exact same sprite names.
"""
import argparse
from hashlib import md5
import json
from pathlib import Path

from client_bundles import load

# display_meta_table.homeBackgroundData multiPicId for themes with day/night forms.
MULTI_PIC = {'tm_lonetrail_1': 'tm_lonetrail_1_all', 'tm_volcano_1': 'tm_volcano_1_all'}


def export_icons(source, art):
    raw = source.read_bytes()
    checksum = md5(raw).hexdigest()
    env = load(raw)
    sprites = {path: obj for path, obj in env.container.items() if obj.type.name == 'Sprite'}
    count = 0
    for layout in sorted(art.glob('tm_*/layout.json')):
        if json.loads(layout.read_text())['sources']['arts/ui/hometheme/common.ab'] != checksum:
            continue
        theme = layout.parent.name
        key = MULTI_PIC.get(theme, theme)
        sprite = sprites[f'dyn/arts/ui/hometheme/previewitem/{key}.png'].read()
        image = sprite.image
        if sprite.m_Name != key or image.size != (341, 114):
            raise ValueError(f'Unexpected preview strip for {theme}')
        image.save(layout.parent / 'preview.webp', 'WEBP', lossless=True, method=6)
        count += 1
    if not count:
        raise ValueError(f'No layout matches {source} ({checksum})')
    print(f'{checksum}: {count} theme previews')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bundles', nargs='+', type=Path)
    parser.add_argument('--art', type=Path, default=Path('public/event-preview'))
    args = parser.parse_args()
    for bundle in args.bundles:
        export_icons(bundle, args.art)
