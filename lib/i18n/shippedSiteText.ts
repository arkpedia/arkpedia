import { readShippedFile } from '@/lib/content/shippedTable';
import type { SiteMessage } from './catalogues';

/**
 * The site's English text as the build shipped it: every catalogue's messages and Admin's
 * feature list, written to public/_site-text/en.json by scripts/build/build-site-text.ts
 * (generate:public) from lib/i18n/catalogues.ts.
 *
 * API routes read it from here and never import the catalogues. Next compiles API routes apart
 * from pages, so a catalogue both import is bundled twice into handler.mjs, the Worker bundle
 * every cold start loads: on 2026-12-09 that second copy was 0.47 MB of all 42 catalogues, and it
 * grows with every area moved onto the layer. Pages still import their own catalogue.
 * scripts/tests/test-site-text.ts fails if an API route reaches lib/i18n/catalogues.ts.
 */
export interface ShippedSiteText {
  features: { feature: string; title: string }[];
  messages: SiteMessage[];
}

export const SITE_TEXT_FILE = '_site-text/en.json';

let shipped: Promise<ShippedSiteText> | null = null;

/** Read once per isolate in production. In development the file is read each time, so a
 *  regenerated one (`npx tsx scripts/build/build-site-text.ts`) shows without a restart. */
export function readSiteText(): Promise<ShippedSiteText> {
  if (process.env.NODE_ENV !== 'production') return readShippedFile<ShippedSiteText>(`public/${SITE_TEXT_FILE}`, SITE_TEXT_FILE);
  shipped ??= readShippedFile<ShippedSiteText>(`public/${SITE_TEXT_FILE}`, SITE_TEXT_FILE).catch(error => {
    shipped = null;
    throw error;
  });
  return shipped;
}
