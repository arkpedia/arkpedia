// Apply the same account ingress protection on canonical and direct Worker requests.
import { protectPreviewRequest } from './preview-security.mjs';
import { refreshDailyServices } from './daily-refresh.mjs';
import { refreshChangedRelease } from './content-refresh-cron.mjs';
import app from '../../.open-next/worker.js';
export { DOQueueHandler } from '../../.open-next/worker.js';

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === '0 10,11 * * *') {
      const hour = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Zurich', hour: '2-digit', hourCycle: 'h23',
      }).format(event.scheduledTime);
      if (hour !== '12' || !env.ARKPEDIA_RELEASE_REFRESH_SECRET) return;
      const response = await app.fetch(new Request('https://www.arkpedia.net/api/release-refresh?scope=skin-planner', {
        method: 'POST', headers: { Authorization: `Bearer ${env.ARKPEDIA_RELEASE_REFRESH_SECRET}` },
      }), env, ctx);
      if (!response.ok) throw Error(`Skin Planner cron revalidation failed (${response.status})`);
      return;
    }
    if (event.cron === '*/5 * * * *') {
      await refreshChangedRelease(env, { appFetch: (request) => app.fetch(request, env, ctx) });
      return;
    }
    await refreshDailyServices(env);
  },
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.origin === env.ARKPEDIA_DASHBOARD_ORIGIN && url.pathname === '/') {
      return Response.redirect(new URL('/dashboard/campaigns', url), 302);
    }
    // This authenticated document sets a CSP for its one private review origin.
    if (url.origin === env.ARKPEDIA_DASHBOARD_ORIGIN && url.pathname === '/api/dashboard/release-review') {
      return app.fetch(request, env, ctx);
    }
    return protectPreviewRequest(request, env, () => app.fetch(request, env, ctx));
  },
};
