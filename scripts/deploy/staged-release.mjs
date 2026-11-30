const SHA = /^[a-f0-9]{40}$/;
const HASH = /^[a-f0-9]{64}$/;
export const WORKER_VERSION = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const REVIEW = /^https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*-arkpedia\.cloudflare-1ff\.workers\.dev$/;
const PREFIX = 'arkpedia-main-release-v1:';

export function releaseReviewOrigin(value) {
  return typeof value === 'string' && REVIEW.test(value) ? value : null;
}

export function releaseMessage({ source, fingerprint, checkRun, previousVersion, reviewOrigin }) {
  if (!SHA.test(source ?? '') || !HASH.test(fingerprint ?? '') || !Number.isSafeInteger(checkRun) || checkRun < 1
    || !WORKER_VERSION.test(previousVersion ?? '') || (reviewOrigin !== undefined && !releaseReviewOrigin(reviewOrigin))) {
    throw Error('Invalid release ownership.');
  }
  return PREFIX + JSON.stringify({ source, fingerprint, checkRun, previousVersion, reviewOrigin });
}

export function releaseReceipt(message) {
  if (typeof message !== 'string' || !message.startsWith(PREFIX)) return null;
  try {
    const owner = JSON.parse(message.slice(PREFIX.length));
    return releaseMessage(owner) === message ? owner : null;
  } catch { return null; }
}
