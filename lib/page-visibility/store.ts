import type { D1Database } from '@cloudflare/workers-types';
import { dashboardEnv } from '@/lib/dashboard/access';
import { defaultPageVisibility, managedPages, pageIsListed, publicPageVisibility, validPageVisibility, type ManagedPage, type PageVisibilitySetting } from './settings';
import { readNavigation } from '@/lib/nav/navigationStore';
import { readLiveLanguages } from '@/lib/i18n/languageStore';
import type { ApiMetrics } from '@/lib/server/apiMetrics';

const fields = 'id, mode, show_at AS showAt, hide_at AS hideAt, revision';

export async function readPageVisibility(db: D1Database) {
  const { results } = await db.prepare(`SELECT ${fields} FROM page_visibility ORDER BY id`).all<PageVisibilitySetting>();
  const saved = new Map(results.map(row => [row.id, row]));
  return [...(Object.keys(managedPages) as ManagedPage[]).map(id => saved.get(id) ?? defaultPageVisibility(id)),
    ...results.filter(row => !Object.hasOwn(managedPages, row.id) && validPageVisibility(row))];
}

// Direct links always work. Only index a managed page when its listing is confirmed.
export async function readPageListing(id: ManagedPage, env = dashboardEnv()) {
  if (!env.ARKPEDIA_ACCOUNTS_DB || env.ARKPEDIA_DEPLOYMENT_ROLE === 'staging') return false;
  const settings = await readPageVisibility(env.ARKPEDIA_ACCOUNTS_DB).catch(() => []);
  return settings.some(row => row.id === id && pageIsListed(row, Date.now()));
}

export async function savePageVisibility(db: D1Database, setting: PageVisibilitySetting, actor: string) {
  const saved = await db.prepare(`UPDATE page_visibility SET mode=?, show_at=?, hide_at=?, editor=?, revision=revision+1
    WHERE id=? AND revision=? RETURNING ${fields}`)
    .bind(setting.mode, setting.showAt, setting.hideAt, actor, setting.id, setting.revision)
    .first<PageVisibilitySetting>();
  if (saved || setting.revision !== 0) return saved;
  // A newly managed page starts unlisted in code. The first edit creates its setting,
  // and a concurrent first edit still receives the normal revision conflict.
  return db.prepare(`INSERT INTO page_visibility (id, mode, show_at, hide_at, editor, revision)
    VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT (id) DO NOTHING RETURNING ${fields}`)
    .bind(setting.id, setting.mode, setting.showAt, setting.hideAt, actor)
    .first<PageVisibilitySetting>();
}

export async function readPublicPageVisibility(metric?: ApiMetrics) {
  const db = dashboardEnv().ARKPEDIA_ACCOUNTS_DB;
  if (!db) { metric?.failed(undefined, 'app.configure'); return publicPageVisibility([], Date.now()); }
  // Compute language versions against the same menu snapshot sent to the browser.
  metric?.phase('d1.visibility');
  const menu = readNavigation(db).catch(error => { metric?.failed(error, 'd1.navigation'); return null; });
  const listing = readPageVisibility(db).catch(error => { metric?.failed(error, 'd1.visibility'); return []; });
  const [settings, navigation, languages] = await Promise.all([listing, menu, readLiveLanguages(db, menu, metric)]);
  return { ...publicPageVisibility(settings, Date.now()), ...(navigation?.revision ? { navigation: navigation.layout } : {}), ...(languages.length ? { languages } : {}) };
}
