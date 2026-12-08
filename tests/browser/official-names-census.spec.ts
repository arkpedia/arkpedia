import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { officialBanner, officialEvent } from '../../lib/i18n/officialMaterial';
import type { RegionalSchedules } from '../../lib/time/regional';
import { censusRoutes } from './census-routes';

/*
 * Discovery census, run by hand: every census address in Japanese, listing each visible text and
 * label that still prints an English game name whose official Japanese name differs. Needs the
 * real names (data/official-names.json from arkpedia-data, written out by
 * scripts/build/build-official-names.ts). Run with OFFICIAL_NAMES_CENSUS=1; the findings go to
 * test-results/official-names-census/.
 */
test.skip(process.env.OFFICIAL_NAMES_CENSUS !== '1', 'a discovery tool, run by hand');

const OUT = path.join('test-results', 'official-names-census');
type Kind = 'operator' | 'outfit' | 'branch' | 'event' | 'banner';

function dictionary(): { english: string; official: string; kind: Kind }[] {
  const slice = JSON.parse(fs.readFileSync('public/official-names-ja.json', 'utf8')) as { operators: Record<string, string>; outfits: Record<string, string>; branches: Record<string, string> };
  const skins = JSON.parse(fs.readFileSync('data/skins.json', 'utf8')) as { name: string; skinId?: string }[];
  const table = JSON.parse(fs.readFileSync('data/regional-schedules.json', 'utf8')) as RegionalSchedules;
  const out = new Map<string, { english: string; official: string; kind: Kind }>();
  const add = (english: string, official: string | null | undefined, kind: Kind) => {
    const name = english.trim();
    if (!official || name.length < 4 || name === official.trim() || out.has(name)) return;
    out.set(name, { english: name, official, kind });
  };
  for (const [name, official] of Object.entries(slice.operators)) add(name, official, 'operator');
  for (const skin of skins) if (skin.skinId) add(skin.name, slice.outfits[skin.skinId], 'outfit');
  for (const [name, official] of Object.entries(slice.branches)) add(name, official, 'branch');
  for (const name of Object.keys(table.servers.en?.events ?? {})) {
    const official = officialEvent(table, 'ja', name)?.name;
    add(name, official, 'event');
    // The shortened forms pages print: no bracketed tag, no "Rerun".
    add(name.replace(/\[[^\]]*\]/g, '').replace(/\brerun\b/gi, '').replace(/\s+/g, ' ').trim(), official, 'event');
  }
  for (const name of Object.keys(table.servers.en?.banners ?? {})) {
    const official = officialBanner(table, 'ja', name)?.name;
    add(name, official, 'banner');
    add(name.replace(/\[[^\]]*\]/g, '').replace(/\brerun\b/gi, '').replace(/\s+/g, ' ').trim(), official, 'banner');
  }
  return [...out.values()];
}

const NAMES = dictionary();

for (const route of censusRoutes()) {
  test(`census ${route}`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${route}${route.includes('?') ? '&' : '?'}lang=ja`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja', { timeout: 30_000 });
    // Names arrive after the page draws; give the files and lazy lists a moment.
    await page.waitForTimeout(4000);
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(1500);
    const findings = await page.evaluate((names) => {
      const found: { english: string; kind: string; where: string; text: string; attr?: string }[] = [];
      const boundary = (text: string, name: string) => {
        let at = text.indexOf(name);
        while (at >= 0) {
          const before = text[at - 1] ?? ' ', after = text[at + name.length] ?? ' ';
          if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) return true;
          at = text.indexOf(name, at + 1);
        }
        return false;
      };
      const where = (element: Element) => {
        const parts: string[] = [];
        for (let node: Element | null = element; node && parts.length < 3; node = node.parentElement) {
          const cls = typeof node.className === 'string' ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
          parts.push(`${node.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`);
        }
        return parts.join(' < ');
      };
      const check = (text: string, element: Element, attr?: string) => {
        for (const name of names) if (text.includes(name.english) && boundary(text, name.english)) found.push({ english: name.english, kind: name.kind, where: where(element), text: text.trim().slice(0, 120), ...(attr ? { attr } : {}) });
      };
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(parent.tagName) || !node.textContent?.trim()) continue;
        if (!(parent as HTMLElement).offsetParent && getComputedStyle(parent).position !== 'fixed') continue;
        check(node.textContent, parent);
      }
      for (const element of document.body.querySelectorAll('[alt], [aria-label], [title], [placeholder]')) {
        for (const attr of ['alt', 'aria-label', 'title', 'placeholder']) {
          const value = element.getAttribute(attr);
          if (value) check(value, element, attr);
        }
      }
      return found;
    }, NAMES);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, `${info.project.name}-${route.replace(/[^a-z0-9]+/gi, '_') || 'home'}.json`), JSON.stringify({ route, findings }, null, 1));
  });
}
