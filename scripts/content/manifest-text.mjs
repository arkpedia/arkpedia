import { MANIFEST_WARNING_BYTES, MAX_MANIFEST_BYTES } from '../../lib/content/manifestLimit.mjs';

const entries = value => Object.entries(value).map(([key, entry]) => `${JSON.stringify(key)}:${JSON.stringify(entry)}`).join(',\n');
const group = value => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length;

/** A release manifest as it is published: JSON with one page, file or source on each line, so a
 *  release's diff in arkpedia-data still reads, without the indentation that was an eighth of it. */
export const manifestText = manifest => `{\n${Object.entries(manifest)
  .filter(([, value]) => value !== undefined)
  .map(([key, value]) => `${JSON.stringify(key)}:${group(value) ? `{\n${entries(value)}\n}` : JSON.stringify(value)}`)
  .join(',\n')}\n}\n`;

/** What is wrong with a manifest of this size: an `error` stops the release, a `warning` does not. */
export function manifestSize(bytes) {
  const size = `The release manifest is ${(bytes / 1e6).toFixed(2)} MB`;
  const limit = `${MAX_MANIFEST_BYTES / 1e6} MB`;
  if (bytes > MAX_MANIFEST_BYTES) return { error: `${size}, over the ${limit} the site reads (lib/content/manifestLimit.mjs)` };
  if (bytes > MANIFEST_WARNING_BYTES) return { warning: `${size} of the ${limit} the site reads: raise lib/content/manifestLimit.mjs in an app release before it is reached` };
  return {};
}
