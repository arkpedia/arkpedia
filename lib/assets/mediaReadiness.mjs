// Server/build-side checks shared with the isolated public publisher.
import { createHash } from 'node:crypto';
export { MAX_READY_BYTES, MAX_READY_PINS, readyIdentity, validateReadiness } from './validateReadiness.mjs';

const record = value => value && typeof value === 'object' && !Array.isArray(value);

// Hash the complete map before projecting a code-only subtree for the browser.
// A materialized pin has positive evidence of its own, distinct from no evidence.
export function mediaEvidence(native) {
  if (native === undefined) return 'materialized';
  // JSON object insertion order has no routing meaning. Preserve filename
  // arrays verbatim when comparing independent serializations of the same map.
  const json = JSON.stringify(native, (_, value) => record(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
  return createHash('sha256').update(json).digest('hex');
}
