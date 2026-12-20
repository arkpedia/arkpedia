import { execFileSync } from 'node:child_process';
import { readyIdentity } from '../../lib/assets/mediaReadiness.mjs';
import { publicReadiness } from '../content/media-pins.mjs';
import { verifyReceiptGraph } from '../content/readiness-graph.mjs';

// Public preflight checks the exact logical pins used by this build and the
// live release. The writer verifies all retained physical targets under R2.
const plan = JSON.parse(execFileSync(process.execPath, ['scripts/content/asset-mirror-plan.mjs'], {
  encoding: 'utf8', timeout: 120_000, maxBuffer: 2_000_000,
}));
await verifyReceiptGraph(plan, async pin => {
  const receipt = await publicReadiness(pin);
  console.log(`R2 ready: ${readyIdentity(pin)} (${receipt.files} files)`);
  return receipt;
}, { physical: false });
