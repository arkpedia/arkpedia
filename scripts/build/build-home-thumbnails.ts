// Bundle small picker images with the app. A new theme's Terminal sprite comes
// from its checked layout, except where that layer is a mask or a plain fill.
import { mkdirSync, readFileSync } from 'node:fs';
import { getSharp } from 'next/dist/server/image-optimizer/transform.js';
import { getHomePreview, homePreviewCatalogue } from '../../lib/home/previews';
import type { ProjectedLayout } from '../../components/events/ProjectedHomeLayout';

const sharp = getSharp(1, false);
const output = 'public/home-screen';
const art: Record<string, string> = {
  tm_hunter_1: 'btn_squad',
  tm_lonetrail_1: 'btn_squad_day_front',
  tm_rainbowsix_1: 'btn_store',
  tm_redvelvet_1: 'btn_shop_title',
  tm_sanrio_1: 'icon_sanrio_logo',
  tm_volcano_1: 'btn_squad_day',
};

async function build() {
  mkdirSync(output, { recursive: true });
  const { backgrounds, themes } = homePreviewCatalogue();
  for (const { id, image } of backgrounds) {
    await sharp('public' + image).resize(288, 162).webp().toFile(`${output}/${id}.webp`);
  }
  for (const { id } of themes) {
    const layout = getHomePreview(undefined, id)?.theme?.layout;
    if (!layout) throw new Error(`Missing UI layout for ${id}`);
    const { layers }: ProjectedLayout = JSON.parse(readFileSync('public' + layout.manifest, 'utf8'));
    const sprite = art[id] ?? layers.find(layer => layer.label === 'Terminal')?.sprite;
    if (!sprite) throw new Error(`Missing UI artwork for ${id}`);
    const image = (name: string) => sharp(`public${layout.artRoot}/${name}.webp`);
    // These labels are dark ink on separate background sprites.
    const backing = id === 'tm_lonetrail_1' ? 'btn_squad_day'
      : id === 'tm_rainbowsix_1' ? 'sprite_white_border_f8ba24' : null;
    const thumbnail = backing
      ? image(backing).resize(288, 128, { fit: 'fill' }).composite([
        { input: await image(sprite).resize(264, 112, { fit: 'inside' }).png().toBuffer() },
      ])
      : image(sprite).resize(288, 128, { fit: 'inside' });
    await thumbnail.webp().toFile(`${output}/${id}.webp`);
  }
}

void build();
