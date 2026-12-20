// Content-disabled builds still serve native CDN URLs. Validate their sparse
// maps too, before a build can ship a source revision as a physical address.
import fs from 'node:fs/promises';
import { validateMediaDelivery } from '../../lib/assets/mediaDelivery.mjs';
import { mediaEvidence, readyIdentity } from '../../lib/assets/mediaReadiness.mjs';
import { collectMediaPins, publicReadiness } from '../content/media-pins.mjs';
import { bundledMediaMap } from './bundled-media-map.mjs';

const scope = await collectMediaPins();
const receipts = await Promise.all(scope.pins.map(publicReadiness));
const maps = {}, evidence = {};
for (const ready of receipts) {
  const { repository, revision, native } = ready;
  evidence[readyIdentity(ready)] = mediaEvidence(native);
  if (native) (maps[repository] ??= {})[revision] = bundledMediaMap(repository, revision, native, scope);
}
validateMediaDelivery(maps);
await fs.mkdir('.cache', { recursive: true });
await fs.writeFile('.cache/native-media-delivery.json', JSON.stringify(maps));
await fs.writeFile('.cache/native-media-evidence.json', JSON.stringify(evidence));
console.log(`Bundled native media maps: ${Buffer.byteLength(JSON.stringify(maps))} bytes, ${receipts.length} verified pins`);
