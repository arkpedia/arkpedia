import { chromium, type Browser } from '@playwright/test';

/** A request still open after this long is named in the log. */
const STALL_MS = Number(process.env.ARKPEDIA_STALL_MS) || 10_000;

/**
 * Prints every request a browser test leaves open for STALL_MS, with its page. A request that
 * never answers holds `goto`, `reload` and `networkidle` until the test times out, and the
 * timeout names no address: on 2026-12-16 ten tests on ten pages failed that way over three
 * runs. Loaded by playwright.config.ts, which every worker reads, so it covers every spec.
 */
export function nameStalledRequests() {
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async options => watch(await launch(options));
}

function watch(browser: Browser): Browser {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async options => {
    const context = await newContext(options);
    const timers = new Map<object, NodeJS.Timeout>();
    const ended = (request: object) => { clearTimeout(timers.get(request)); timers.delete(request); };
    context.on('request', request => {
      const timer = setTimeout(() => {
        let page = '';
        try { page = request.frame().url(); } catch { /* a worker's request has no frame */ }
        console.log(`STALLED ${STALL_MS / 1000}s: ${request.method()} ${request.url().slice(0, 300)} (${request.resourceType()}) on ${page}`);
      }, STALL_MS);
      timer.unref();
      timers.set(request, timer);
    });
    context.on('requestfinished', ended);
    context.on('requestfailed', ended);
    context.on('close', () => { for (const timer of timers.values()) clearTimeout(timer); });
    return context;
  };
  return browser;
}
