import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canonicalUrl, pageTitle, SITE_ORIGIN } from '../../lib/seo/site';
import { breadcrumbJsonLd, eventJsonLd, gameModeJsonLd, operatorJsonLd, serializeJsonLd, toolJsonLd, websiteJsonLd } from '../../lib/seo/structuredData';

/* Every page says what it is: a title, a description and the address it is indexed under, through
 * PageMeta (components/layout/PageMeta.tsx). Before it, 794 of the 839 published pages shared
 * one title and one description (the operator, stage-content and event pages among them). */

/** A page without PageMeta, and why. */
const EXCEPTIONS: Record<string, string> = {
  'pages/home.tsx': 'a redirect to /',
  'pages/events/index.tsx': 'a permanent redirect to /schedule',
  'pages/music/[albumId].tsx': 'a redirect to /music',
  'pages/sitemap.xml.tsx': 'the sitemap itself, no document',
  'pages/stages/browse.tsx': 'sets its own title and description from the stage on screen',
  'pages/enemies/index.tsx': 'sets its own title and description from the enemy on screen',
};

function pageFiles(dir = 'pages'): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'api' || entry.name === 'dev' ? [] : pageFiles(file);
    return /\.tsx$/.test(entry.name) && !/^_/.test(entry.name) ? [file] : [];
  });
}

test('every page carries PageMeta, or sets its own title and description, or is listed here with why', () => {
  const problems: string[] = [];
  for (const file of pageFiles()) {
    let text = fs.readFileSync(file, 'utf8');
    // A page of Arkpedia Endfield is its view, which the Endfield site shows too.
    const view = /^export \{ default \} from '@\/(endfield\/views\/\w+)';/.exec(text)?.[1];
    if (view) text = fs.readFileSync(`${view}.tsx`, 'utf8');
    if (/^(?:\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/))*\s*export \{ default[^\n]*\} from '/.test(text)) continue; // another page under a second name
    if (file in EXCEPTIONS) {
      if (/<PageMeta/.test(text)) problems.push(`${file} has PageMeta: drop it from the exceptions`);
      else if (/browse|enemies/.test(file) && !(/<title[\s>]/.test(text) && /name="description"/.test(text))) problems.push(`${file} no longer sets its own title and description`);
      continue;
    }
    if (!/<PageMeta\b/.test(text)) problems.push(`${file} has no PageMeta`);
    if (/<title>/.test(text)) problems.push(`${file} still writes a <title> beside PageMeta`);
  }
  for (const file of Object.keys(EXCEPTIONS)) if (!fs.existsSync(file)) problems.push(`${file} is excepted but no longer exists`);
  assert.deepEqual(problems, []);
});

test('the title and the canonical address take the site\'s form', () => {
  assert.equal(pageTitle('Farming Guide'), 'Farming Guide — Arkpedia');
  assert.equal(SITE_ORIGIN, 'https://www.arkpedia.net');
  assert.equal(canonicalUrl('/farming'), 'https://www.arkpedia.net/farming');
  assert.equal(canonicalUrl('/'), 'https://www.arkpedia.net/');
  // An old route name is indexed under its public name (config/pilot-route-aliases.json).
  assert.equal(canonicalUrl('/pulls'), 'https://www.arkpedia.net/pull-planner');
  assert.equal(canonicalUrl('/gamemodes/stronghold-protocol'), 'https://www.arkpedia.net/game-modes/stronghold-protocol');
  // The address keeps its encoding and loses its query and fragment.
  assert.equal(canonicalUrl("/operators/Ch'en%20the%20Holungday#skills"), "https://www.arkpedia.net/operators/Ch'en%20the%20Holungday");
  assert.equal(canonicalUrl('/enemies?e=slug'), 'https://www.arkpedia.net/enemies');
});

test('pages/_app.tsx keys its fallback tags the way PageMeta does, so a page\'s values replace them', () => {
  const app = fs.readFileSync('pages/_app.tsx', 'utf8');
  const meta = fs.readFileSync('components/layout/PageMeta.tsx', 'utf8');
  for (const key of ['title', 'description', 'og:title', 'og:description', 'og:image']) {
    assert.match(app, new RegExp(`key="${key}"`), `_app keys ${key}`);
    assert.match(meta, new RegExp(`key="${key}"`), `PageMeta keys ${key}`);
  }
  assert.match(meta, /jsonLd && !noindex/);
});

test('structured data helpers produce valid Schema.org payloads and escape closing script tags', () => {
  const site = websiteJsonLd();
  assert.equal(site['@type'], 'WebSite');
  assert.equal(site.url, 'https://www.arkpedia.net/');
  const action = site.potentialAction as { target: { urlTemplate: string } };
  assert.equal(action.target.urlTemplate, 'https://www.arkpedia.net/search?s={search_term_string}');

  const crumbs = breadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Operators', path: '/operators' },
  ]);
  assert.equal(crumbs['@type'], 'BreadcrumbList');
  assert.equal((crumbs.itemListElement as Array<{ item: string }>)[1].item, 'https://www.arkpedia.net/operators');

  const operator = operatorJsonLd({
    name: "Ch'en</script>",
    description: 'Guard',
    path: "/operators/Ch'en",
    image: '/operators/chen.webp',
  });
  assert.equal(operator.length, 2);
  assert.equal((operator[1] as { '@type': string })['@type'], 'WebPage');
  assert.deepEqual((operator[1] as { primaryImageOfPage: unknown }).primaryImageOfPage, {
    '@type': 'ImageObject',
    url: 'https://www.arkpedia.net/operators/chen.webp',
  });
  assert.equal(serializeJsonLd(operator).includes('</script>'), false);
  assert.equal(serializeJsonLd(operator).includes('\\u003c/script>'), true);

  const event = eventJsonLd({
    name: 'Il Siracusano',
    description: 'Side Story',
    path: '/events/Il%20Siracusano',
    image: null,
  });
  assert.equal((event[1] as { '@type': string })['@type'], 'WebPage');
  assert.equal('primaryImageOfPage' in event[1], false);

  const ccb = gameModeJsonLd({
    name: 'Contingency Contract',
    description: 'Battleplan archive',
    path: '/game-modes/ccb',
  });
  assert.equal((ccb[0] as { itemListElement: unknown[] }).itemListElement.length, 3);
  assert.equal((ccb[1] as { url: string }).url, 'https://www.arkpedia.net/game-modes/ccb');

  const modesIndex = gameModeJsonLd({
    name: 'Game Modes',
    description: 'Arknights game modes',
    path: '/game-modes',
  });
  assert.equal((modesIndex[0] as { itemListElement: unknown[] }).itemListElement.length, 2);

  const tool = toolJsonLd({
    name: 'Trends',
    description: 'Operator and enemy statistics',
    path: '/tools/trends',
  });
  assert.equal((tool[0] as { itemListElement: unknown[] }).itemListElement.length, 2);
  assert.equal((tool[1] as { url: string }).url, 'https://www.arkpedia.net/tools/trends');
});
