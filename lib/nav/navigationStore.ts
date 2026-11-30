import type { D1Database } from '@cloudflare/workers-types';
import { completeNavigation, defaultNavigation, type NavigationLayout, type NavigationSettings } from './navigationSettings';

export async function readNavigation(db: D1Database): Promise<NavigationSettings> {
  const row = await db.prepare('SELECT layout, revision FROM navigation_settings WHERE id = 1').first<{ layout: string; revision: number }>();
  return row ? { revision: row.revision, layout: completeNavigation(JSON.parse(row.layout) as NavigationLayout) }
    : { revision: 0, layout: defaultNavigation };
}

export async function saveNavigation(db: D1Database, setting: NavigationSettings, actor: string) {
  return db.prepare(`UPDATE navigation_settings SET layout = ?, revision = revision + 1, editor = ?
    WHERE id = 1 AND revision = ? RETURNING revision`)
    .bind(JSON.stringify(completeNavigation(setting.layout)), actor, setting.revision).first<{ revision: number }>();
}
