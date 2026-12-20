import { AsyncLocalStorage } from 'node:async_hooks';

type Candidate = {
  value: unknown;
  commit: (etag?: string) => Promise<boolean>;
};

type Render = { key: string; candidate?: Candidate };

// Next's API handler and the OpenNext cache adapter are bundled separately.
// Share only the async-local handle. Each in-process revalidation, including
// parallel paths in one request, owns its own candidate and commit function.
const scope = Symbol.for('arkpedia.page-render');
const runtime = globalThis as typeof globalThis & { [scope]?: AsyncLocalStorage<Render> };

export function activeRender() { return runtime[scope]?.getStore(); }

export async function renderPage(key: string, regenerate: () => Promise<void>): Promise<Candidate> {
  const render: Render = { key };
  const storage = runtime[scope] ??= new AsyncLocalStorage<Render>();
  await storage.run(render, regenerate);
  // OpenNext registers the write before returning from the cache handler.
  // A failed render, redirect or late callback never gets permission to commit.
  if (!render.candidate) throw Error('Missing rendered page');
  return render.candidate;
}
