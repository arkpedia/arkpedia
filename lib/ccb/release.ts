import { loadRelease, readPublishedPublicJson } from '../content/release';
import { readCcbManifest } from '../content/shippedTable';
import type { BattleplanManifest } from './types';
import type { StageVideoTarget } from './videoTargets';

type Manifest = BattleplanManifest & { videoStages?: StageVideoTarget[] };

/** Keep the overview, board, guide targets and stage details on one content revision.
 * Older releases have no HCM files, so use the app's complete snapshot in that case. */
export async function readMatrixRelease() {
  const loaded = await loadRelease();
  const file = '_ccb/manifest.json';
  if (loaded?.manifest.files[file]) {
    try {
      const manifest = await readPublishedPublicJson<Manifest>(loaded, file, 1_000_000);
      const url = manifest?.matrixCatalogueUrl;
      if (manifest?.matrixSummary && manifest.videoStages && url && /^\/_ccb\/matrix-[a-f0-9]{16}\.json$/.test(url)
          && loaded.manifest.files[url.slice(1)]?.path === `public${url}`) {
        return { manifest, catalogueUrl: `${loaded.context.baseUrl}/public${url}`, release: loaded.pageContext };
      }
    } catch (error) {
      console.warn('[HCM] Using bundled catalogue', error);
    }
  }
  const manifest = await readCcbManifest<Manifest>();
  return { manifest, catalogueUrl: manifest.matrixCatalogueUrl ?? manifest.catalogueUrl, release: null };
}
