import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { getSharp } from 'next/dist/server/image-optimizer/transform.js';
import { getHomePreview, HOME_THUMBNAILS, homePreviewCatalogue } from '../../lib/home/previews';
import type { ProjectedLayout } from '../../components/events/ProjectedHomeLayout';

const sharp = getSharp(1, false);
const output = 'public' + HOME_THUMBNAILS;

async function build() {
  mkdirSync(output, { recursive: true });
  const { backgrounds, themes } = homePreviewCatalogue();
  for (const { id, image } of backgrounds) {
    await sharp('public' + image).resize(288, 162).webp().toFile(`${output}/${id}.webp`);
  }
  for (const { id } of themes) {
    const layout = getHomePreview(undefined, id)?.theme?.layout;
    if (!layout) throw new Error(`Missing UI layout for ${id}`);
    // The client supplies UI_HOMETHEME_PREVIEW strips independently of the
    // animated HUD. For a newly imported theme, use its Terminal until a strip
    // is available from export_home_theme_icons.py.
    let image = `public${layout.artRoot}/preview.webp`;
    if (!existsSync(image)) {
      const { layers }: ProjectedLayout = JSON.parse(readFileSync('public' + layout.manifest, 'utf8'));
      const sprite = layers.find(layer => layer.label === 'Terminal')?.sprite;
      if (!sprite) throw new Error(`Missing UI artwork for ${id}`);
      image = `public${layout.artRoot}/${sprite}.webp`;
    }
    await sharp(image).resize(288, 128, { fit: 'inside' }).webp().toFile(`${output}/${id}.webp`);
  }
}

void build();
