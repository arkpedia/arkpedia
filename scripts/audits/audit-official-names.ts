import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { officialBanner, officialEvent } from '../../lib/i18n/officialMaterial';
import type { RegionalSchedules } from '../../lib/time/regional';
import { censusRoutes } from '../../tests/browser/census-routes';

/*
 * Discovery census, run by hand against a running site (default http://localhost:3192, or
 * ARKPEDIA_CENSUS_BASE): every census address in Japanese, listing each visible text and label
 * that still prints an English game name whose official Japanese name differs.
 *
 *   npm run audit:official-names
 *
 * Needs the real names: data/official-names.json from arkpedia-data, written out by
 * scripts/build/build-official-names.ts into public/official-names-ja.json, and a site built
 * with them. The findings go to test-results/official-names-census/, one file per page, and a
 * summary by place to stdout.
 *
 * A script and not a spec: only the layout census may load every census page in the browser
 * suite (scripts/tests/test-layout-census.ts). When the remaining matches are an allowlist,
 * the check moves onto that load.
 */

const BASE = process.env.ARKPEDIA_CENSUS_BASE ?? 'http://localhost:3192';
const OUT = path.join('test-results', 'official-names-census');
type Kind = 'operator' | 'outfit' | 'branch' | 'event' | 'banner';
interface Name { english: string; official: string; kind: Kind; operator?: string }
/* Names the site prints that have no official Japanese name. They only stop a shorter name
   inside them from counting: "Angelina" in "Angelina the Mellow Wish" is not Angelina. */
interface Dictionary { names: Name[]; longer: string[] }
interface Finding { english: string; kind: string; where: string; text: string; attr?: string }

function dictionary(): Dictionary {
  const slice = JSON.parse(fs.readFileSync('public/official-names-ja.json', 'utf8')) as { operators: Record<string, string>; outfits: Record<string, string>; branches: Record<string, string> };
  if (!Object.keys(slice.operators).length) throw new Error('public/official-names-ja.json has no names: put data/official-names.json in place and run scripts/build/build-official-names.ts');
  const skins = JSON.parse(fs.readFileSync('data/skins.json', 'utf8')) as { name: string; model: string; skinId?: string }[];
  const table = JSON.parse(fs.readFileSync('data/regional-schedules.json', 'utf8')) as RegionalSchedules;
  const out = new Map<string, Name>();
  const add = (english: string, official: string | null | undefined, kind: Kind, operator?: string) => {
    const name = english.trim();
    if (!official || name.length < 4 || name === official.trim() || out.has(name)) return;
    out.set(name, { english: name, official, kind, ...(operator ? { operator } : {}) });
  };
  for (const [name, official] of Object.entries(slice.operators)) add(name, official, 'operator');
  for (const skin of skins) if (skin.skinId) add(skin.name, slice.outfits[skin.skinId], 'outfit', skin.model);
  // A class shares its English name with a branch ("Medic"); classes have no official names yet, and
  // a class chip is not a branch left in English.
  const CLASSES = new Set(['Vanguard', 'Guard', 'Defender', 'Sniper', 'Caster', 'Medic', 'Supporter', 'Specialist']);
  for (const [name, official] of Object.entries(slice.branches)) if (!CLASSES.has(name)) add(name, official, 'branch');
  // The shortened forms pages print: no bracketed tag, no "Rerun".
  const short = (name: string) => name.replace(/\[[^\]]*\]/g, '').replace(/\brerun\b/gi, '').replace(/\s+/g, ' ').trim();
  for (const name of Object.keys(table.servers.en?.events ?? {})) {
    const official = officialEvent(table, 'ja', name)?.name;
    add(name, official, 'event');
    add(short(name), official, 'event');
  }
  for (const name of Object.keys(table.servers.en?.banners ?? {})) {
    const official = officialBanner(table, 'ja', name)?.name;
    add(name, official, 'banner');
    add(short(name), official, 'banner');
  }
  const longer = new Set<string>(skins.map(skin => skin.name.trim()));
  for (const rarity of [1, 2, 3, 4, 5, 6]) {
    const dir = path.join('data', `operators-${rarity}star`);
    if (fs.existsSync(dir)) for (const file of fs.readdirSync(dir)) if (file.endsWith('.json')) longer.add(file.slice(0, -5));
  }
  for (const name of out.keys()) longer.delete(name);
  return { names: [...out.values()], longer: [...longer].filter(name => name.length >= 4) };
}

/* Runs in the page: every visible text node and every label attribute. */
function scan({ names, longer }: Dictionary): Finding[] {
  const found: Finding[] = [];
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
    let hits = names.filter(name => text.includes(name.english) && boundary(text, name.english)
      // An outfit's name is often a plain word ("Return"): it counts when it is the whole text
      // or its operator is named beside it.
      && (name.kind !== 'outfit' || text.trim() === name.english || (!!name.operator && text.includes(name.operator))));
    // The longest name wins: "Mizuki" inside "Mizuki & Caerula Arbor" is not Mizuki.
    hits = hits.filter(hit => !hits.some(other => other !== hit && other.english.length > hit.english.length && other.english.includes(hit.english)));
    hits = hits.filter(hit => !longer.some(name => name.length > hit.english.length && name.includes(hit.english) && text.includes(name)));
    for (const name of hits) found.push({ english: name.english, kind: name.kind, where: where(element), text: text.trim().slice(0, 120), ...(attr ? { attr } : {}) });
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
}

async function main() {
  const words = dictionary();
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const places = new Map<string, number>();
  let total = 0;
  try {
    for (const route of censusRoutes()) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      // tsx names the functions inside scan() with a __name helper the page does not have.
      await context.addInitScript({ content: 'globalThis.__name = (f) => f;' });
      await context.addInitScript(() => {
        localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
      });
      const page = await context.newPage();
      try {
        await page.goto(`${BASE}${route}${route.includes('?') ? '&' : '?'}lang=ja`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await page.waitForFunction(() => document.documentElement.lang === 'ja', undefined, { timeout: 30_000 });
        // Names arrive after the page draws; give the files and lazy lists a moment.
        await page.waitForTimeout(4000);
        await page.mouse.wheel(0, 4000);
        await page.waitForTimeout(1500);
        const findings = await page.evaluate(scan, words);
        total += findings.length;
        for (const f of findings) {
          const place = `${route} | ${f.where.split(' < ')[0]}${f.attr ? ` @${f.attr}` : ''}`;
          places.set(place, (places.get(place) ?? 0) + 1);
        }
        fs.writeFileSync(path.join(OUT, `${route.replace(/[^a-z0-9]+/gi, '_') || 'home'}.json`), JSON.stringify({ route, findings }, null, 1));
      } catch (error) {
        console.error(`${route}: ${(error as Error).message.split('\n')[0]}`);
        process.exitCode = 1;
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  for (const [place, count] of [...places].sort((a, b) => b[1] - a[1])) console.log(`${count}\t${place}`);
  console.log(`${total} matches in ${places.size} places`);
}

main().catch((error) => { console.error(error); process.exit(1); });
