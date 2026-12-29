import { readShippedFile } from '../content/shippedTable';
import type { NpcArchive } from './npcArchive';

/** Only carry the image replacements in page props. Older builds can lack the compiled archive. */
export async function npcArtTable() {
  const archive = await readShippedFile<NpcArchive>('public/story-reader/npcs.json', 'story-reader/npcs.json').catch(() => null);
  return Object.fromEntries((archive?.entries ?? [])
    .filter(npc => npc.art[0]?.startsWith('/content-art/story-npcs/'))
    .map(npc => [npc.id, npc.art]));
}
