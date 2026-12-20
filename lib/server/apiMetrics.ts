import type { NextApiRequest, NextApiResponse } from 'next';

type Endpoint = 'site-updates' | 'page-visibility' | 'sponsor-campaigns' | 'cloud-account' | 'rankings'
  | 'ranking-refresh' | 'skin-results' | 'pull-results' | 'endfield-results';
type Stage = 'app.request' | 'app.decode' | 'app.validate' | 'app.configure' | 'app.preview'
  | 'auth.session' | 'limiter.ingress' | 'd1.limit' | 'd1.snapshot' | 'd1.create' | 'd1.archive'
  | 'd1.write' | 'd1.updates' | 'd1.image' | 'd1.translations' | 'd1.campaigns' | 'content.campaigns'
  | 'content.events' | 'd1.navigation' | 'd1.visibility' | 'd1.languages' | 'content.catalogue'
  | 'd1.consent' | 'd1.roster' | 'd1.coverage' | 'd1.battles' | 'd1.clears' | 'd1.deployments'
  | 'r2.snapshot' | 'r2.lease' | 'r2.publish' | 'r2.wait' | 'app.refresh' | 'd1.backoff' | 'd1.aggregate';
type Outcome = 'hit' | 'miss' | 'stale' | 'forced' | 'fallback' | 'deferred' | 'busy' | 'changed' | 'unchanged' | 'initial';
type Scope = 'roster' | 'full' | 'stage';

export function errorClass(error: unknown) {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (error instanceof Error && 'code' in error && error.code === 'COMMUNITY_CONSENT_CHANGED') return 'consent-changed';
  if (/D1.*overloaded/i.test(message)) return 'd1-overload';
  if (/ranking refresh is busy/i.test(message)) return 'busy';
  if (/timeout|timed out|deadline/i.test(message)) return 'timeout';
  if (/\b(429|10058)\b|TooManyRequests|rate limit/i.test(message)) return 'throttled';
  if (/\b(412|10031)\b|PreconditionFailed|constraint/i.test(message)) return 'conflict';
  if (/no such (table|column)/i.test(message)) return 'schema';
  if (/D1_ERROR|SQLITE_/i.test(message)) return 'database';
  if (error instanceof SyntaxError) return 'decode';
  return 'other';
}

/** One bounded record per sampled invocation or refresh. No URLs, user-supplied
 * methods, account data, queries, exception messages, stacks or request bodies. */
export class ApiMetrics {
  private readonly start = Date.now();
  private last = this.start;
  private current: Stage = 'app.request';
  private readonly timings: Partial<Record<Stage, number>> = {};
  private fault?: { stage: Stage; errorClass: ReturnType<typeof errorClass> };
  outcome?: Outcome;
  reason?: 'empty' | 'expired' | 'consent' | 'legacy' | 'force' | 'overload' | 'leased';
  scope?: Scope;
  retries = 0;
  constructor(private readonly endpoint: Endpoint, private readonly method: string | undefined) {}

  phase(stage: Stage) {
    const now = Date.now();
    this.timings[this.current] = (this.timings[this.current] ?? 0) + now - this.last;
    this.last = now;
    this.current = stage;
  }

  failed(error: unknown, stage = this.current) {
    this.fault ??= { stage, errorClass: errorClass(error) };
  }

  includeRefresh(trace: ApiMetrics) {
    this.retries += trace.retries;
    this.fault ??= trace.fault;
    if (trace.outcome === 'fallback') this.outcome = 'fallback';
  }

  finish(status: number) {
    if (!Number.isInteger(status)) return;
    this.phase(this.current);
    const [dependency, stage] = (this.fault?.stage ?? this.current).split('.');
    const method = this.method && ['GET','HEAD','POST','DELETE','PUT','PATCH'].includes(this.method) ? this.method : 'OTHER';
    console.info({
      message: 'arkpedia_api', endpoint: this.endpoint, method, status, dependency, stage,
      outcome: status >= 500 && this.outcome !== 'busy' && this.outcome !== 'deferred' ? 'failure'
        : this.outcome ?? (status >= 400 ? 'rejected' : this.fault ? 'fallback' : 'success'),
      errorClass: this.fault?.errorClass ?? (status >= 500 ? 'unavailable' : undefined),
      durationMs: this.last - this.start, timings: this.timings, scope: this.scope, reason: this.reason, retries: this.retries,
    });
  }
}

export function withApiMetrics(endpoint: Endpoint, handler: (req: NextApiRequest, res: NextApiResponse, metric: ApiMetrics) => Promise<unknown>) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    const metric = new ApiMetrics(endpoint, req.method);
    let status = 500;
    try { await handler(req, res, metric); status = res.statusCode; }
    catch (error) { metric.failed(error); throw error; }
    finally { metric.finish(status); }
  };
}
