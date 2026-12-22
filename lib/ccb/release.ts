import { loadRelease, readPublishedPublicJson } from '../content/release';
import { readCcbManifest } from '../content/shippedTable';
import type { BattleplanManifest } from './types';
import type { StageVideoTarget } from './videoTargets';

type Manifest = BattleplanManifest & { videoStages?: StageVideoTarget[] };

/** Keep the overview, board, guide targets and stage details on one content revision.
 * Older releases have no Battleplan files, so use the app's complete snapshot in that case. */
export async function readBattleplanRelease(mode: 'ccb' | 'matrix') {
  const loaded = await loadRelease();
  const file = '_ccb/manifest.json';
  if (loaded?.manifest.files[file]) {
    try {
      const manifest = await readPublishedPublicJson<Manifest>(loaded, file, 1_000_000);
      const matrix = mode === 'matrix';
      const url = matrix ? manifest?.matrixCatalogueUrl : manifest?.catalogueUrl;
      const summary = matrix ? manifest?.matrixSummary : manifest?.ccbSummary;
      const valid = matrix ? /^\/_ccb\/matrix-[a-f0-9]{16}\.json$/ : /^\/_ccb\/catalogue-[a-f0-9]{16}\.json$/;
      if (summary && manifest?.videoStages && url && valid.test(url)
          && loaded.manifest.files[url.slice(1)]?.path === `public${url}`) {
        return { manifest, catalogueUrl: `${loaded.context.baseUrl}/public${url}`, release: loaded.pageContext };
      }
    } catch (error) {
      console.warn('[Battleplan] Using bundled catalogue', error);
    }
  }
  const manifest = await readCcbManifest<Manifest>();
  return { manifest, catalogueUrl: mode === 'matrix' ? manifest.matrixCatalogueUrl ?? manifest.catalogueUrl : manifest.catalogueUrl, release: null };
}
