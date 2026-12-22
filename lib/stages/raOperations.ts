import fs from 'node:fs';
import path from 'node:path';
import { getStageGeometry } from './stages';
import { servedAssetExists } from '@/lib/assets/publicAssets';

interface Operation {
  id: string;
  code: string;
  name: string;
  description: string | null;
  zone: string | null;
  pool: string | null;
  slots: string[];
}
interface Topic {
  stages: Operation[];
  previews: Record<string, string>;
}

export interface OperationMap {
  slug: string;
  art: string | null;
  tiles: string[][];
}

export interface OperationBoard {
  stages: Operation[];
  maps: Record<string, OperationMap>;
}

// Server only. A shared sublevel has a single detail page, even when several
// operations can roll it. Older releases and the surveyed V2 use the regular list.
export function readOperations(id: string, cards: { slug: string; code: string }[]): OperationBoard | null {
  const file = path.join(process.cwd(), 'data/ra-operations.json');
  if (!fs.existsSync(file)) return null;
  const topic = (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, Topic>)[id];
  if (!topic) return null;
  const maps: OperationBoard['maps'] = {};
  for (const { code, slug } of cards) {
    const geometry = getStageGeometry(slug);
    if (!geometry) throw new Error('Missing Reclamation map ' + slug);
    const preview = topic.previews[code];
    const image = `/content-art/${id}/mappreview/${preview}.webp`;
    const art = preview && servedAssetExists(image) ? image : null;
    maps[code] = {
      slug, art,
      tiles: art ? [] : [...geometry.tileGrid].reverse().map(row => row.map(i => geometry.tileLegend[i].key)),
    };
  }
  for (const stage of topic.stages) {
    if (stage.slots.some(key => key && !maps[key])) throw new Error('Missing Reclamation sublevel in ' + stage.id);
  }
  return { stages: topic.stages, maps };
}
