import { storySha256 } from './storyDigest';

/** The review cookie is needed for the site's own pinned text files.
 * Reject redirects, unexpected formats and unreviewed content. */
export async function readStoryTextShard(file:{url:string; hash:string} | undefined, limit:number,
  signal:AbortSignal, fetchImpl:typeof fetch):Promise<unknown> {
  if (!file || signal.aborted || !/^\/story-reader-supplement\/[0-9a-f]{40}\/(?:[a-z0-9_-]+\/)+[a-z0-9_-]+\.json$/.test(file.url)) return;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeout = setTimeout(abort, 12000);
  signal.addEventListener('abort', abort, { once:true });
  try {
    const response = await fetchImpl(file.url, { signal:controller.signal, credentials:'same-origin',
      redirect:'error', referrerPolicy:'no-referrer' });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
        Number(response.headers.get('content-length')) > limit) return;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (controller.signal.aborted || bytes.length > limit || await storySha256(bytes) !== file.hash) return;
    return JSON.parse(new TextDecoder('utf-8', { fatal:true }).decode(bytes));
  } catch { return; }
  finally { signal.removeEventListener('abort', abort); clearTimeout(timeout); }
}
