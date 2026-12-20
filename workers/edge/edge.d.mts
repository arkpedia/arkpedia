type RefreshTarget = { release: string; generation: string } | { absent: true; generation: string };
type RefreshRecord = string | { pages: Record<string, Record<string, RefreshTarget>> } | null;

interface Site {
  fetch(request: Request): Promise<Response>;
}

interface PageCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
  delete(request: Request): Promise<boolean>;
}

export const KEEP_SECONDS: number;
export const BUILD_CHECK_SECONDS: number;
export const STATE_HEADER: string;
export const RELEASE_CHECK_SECONDS: number;
export const RELEASE_RETRY_SECONDS: number;
export const RELEASE_STATE_KEY: string;

export function fromCache(request: Request): boolean;
export function lifetime(headers: Headers): { fresh: number; keep: number } | null;
export function buildOf(url: string, html?: string): string | null;
export function releaseOf(text: string): string | null;
export function readRefreshedRelease(bucket: { get(key: string): Promise<{ json(): Promise<unknown> } | null> }): Promise<RefreshRecord>;
export function notModified(request: Request, headers: Headers): boolean;
export function keptCopy(response: Response, body: ArrayBuffer, plan: { fresh: number; keep: number }, build: string, now: number, release?: string | null): Response;
export function isFresh(kept: Response, now: number): boolean;
export function answerFrom(kept: Response, request: Request, state: string, now: number): Response;
export function createEdge(options?: { now?: () => number }): (
  request: Request,
  bindings: { cache?: PageCache; site: Site; waitUntil: (promise: Promise<unknown>) => void; refreshedRelease: () => Promise<RefreshRecord> },
) => Promise<Response>;
