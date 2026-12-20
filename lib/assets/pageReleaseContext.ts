import type { ContentRelease } from '../content/types';
import type { MediaDeliveryMaps } from './mediaDelivery.mjs';
import { mediaEvidence, readyIdentity, validateReadiness, type ReadyPin } from './mediaReadiness.mjs';

// Server only. Read the same static Next build pin as the importer-shared assetUrl.
const bundledMedia: Readonly<MediaDeliveryMaps> = JSON.parse(process.env.ARKPEDIA_BUNDLED_MEDIA_DELIVERY || '{}');
type Evidence = Readonly<Record<string, string>>;
declare const ARKPEDIA_VERIFIED_MEDIA: Evidence | undefined;
const builtEvidence = typeof ARKPEDIA_VERIFIED_MEDIA === 'undefined' ? {} : ARKPEDIA_VERIFIED_MEDIA;
// A release currently references eleven media pins. Even a complete rollover
// must stay within a bounded number of external reads and one shared deadline.
const MAX_NEW_PINS = 16;

/** Verify a release once before adopting it. The build records full map digests
 * even if its browser bundle uses only one subtree. Old, fully materialized pins
 * have explicit evidence too. Only a previously unseen pin needs a public read. */
export async function verifyReleaseMedia(
  value: unknown, revision: string, assets: Record<string, string>,
  readPin: (key: string, signal: AbortSignal) => Promise<unknown>, previous: Evidence = {}, built: Evidence = builtEvidence,
) {
  const ready = validateReadiness(value, 'arkpedia-data', revision);
  const required = new Map<string, ReadyPin>();
  // Pre-reuse receipts can lack manifest-only references. The manifest pins
  // still need independent proof that they really hold every file.
  for (const pin of [...(ready.references ?? []), ...Object.entries(assets).map(([repository, revision]) => ({ repository, revision }))]) {
    if (pin.repository === 'arkpedia-data') throw Error('Invalid media repository');
    required.set(readyIdentity(pin), pin);
  }
  const evidence: Record<string, string> = {};
  const missing: ReadyPin[] = [];
  for (const [key, pin] of required) {
    const claimed = mediaEvidence(ready.media?.[pin.repository]?.[pin.revision]);
    const verified = previous[key] ?? built[key];
    if (verified === undefined) missing.push(pin);
    else if (verified !== claimed) throw Error(`Inconsistent release media: ${key}`);
    evidence[key] = claimed;
  }
  if (missing.length > MAX_NEW_PINS) throw Error('Too many unverified release media pins');
  if (missing.length) {
    const signal = AbortSignal.timeout(5_000);
    for (let i = 0; i < missing.length; i += 4) {
      signal.throwIfAborted();
      await Promise.all(missing.slice(i, i + 4).map(async pin => {
        const key = readyIdentity(pin);
        const receipt = validateReadiness(await readPin(key, signal), pin.repository, pin.revision);
        if (mediaEvidence(receipt.native) !== evidence[key]) throw Error(`Inconsistent release media: ${key}`);
      }));
    }
  }
  return { media: ready.media, evidence };
}

/**
 * Next embeds the same fallback maps in this build's server and browser bundles.
 * assetUrl chooses the page map or its bundled fallback per repository and revision.
 * A bundled map may cover only a few folders even for the same revision, so omit
 * only exact copies. Compare once when adopting a release, before caching it.
 */
export function pageReleaseContext(context: ContentRelease, bundled = bundledMedia): ContentRelease {
  if (!context.media) return context;
  const { media, ...release } = context;
  const extra: MediaDeliveryMaps = {};
  for (const [repository, revisions] of Object.entries(media)) {
    for (const [revision, map] of Object.entries(revisions)) {
      const fallback = bundled[repository]?.[revision];
      if (fallback && mediaEvidence(fallback) === mediaEvidence(map)) continue;
      (extra[repository] ??= {})[revision] = map;
    }
  }
  return Object.keys(extra).length ? { ...release, media: extra } : release;
}
