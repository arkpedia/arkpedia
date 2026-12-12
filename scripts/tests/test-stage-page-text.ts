import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formatMessage } from '../../lib/i18n/siteText';
import { STAGES_TEXT } from '../../components/stages/strings';

/*
 * Copy on the stage pages. The Terminal home printed "1 seasons" from a `{count} {noun}`
 * that always took the plural, and it formatted an event's closing date in the reader's
 * own locale once mounted, so the render after hydration printed a different string from
 * the server's markup (toLocaleDateString(undefined, ...)).
 */

test('a count takes its noun in the right number', () => {
  const count = (noun: 'season' | 'stage' | 'operation' | 'theme' | 'week', n: number) =>
    formatMessage(STAGES_TEXT.messages[`count.${noun}`], { count: n }, 'en');
  assert.equal(count('season', 1), '1 season');
  assert.equal(count('season', 2), '2 seasons');
  assert.equal(count('stage', 0), '0 stages');
  assert.equal(count('operation', 1), '1 operation');
  assert.equal(count('theme', 3), '3 themes');
  assert.equal(count('week', 1), '1 week');
});

const STAGE_CODE = ['pages/stages', 'components/stages', 'lib/stages'];
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const at = path.join(dir, entry.name);
  return entry.isDirectory() ? files(at) : /\.(tsx?|mjs)$/.test(entry.name) ? [at] : [];
});

test('the stage pages format dates and numbers in a locale they name, never the visitor\'s', () => {
  // No locale, `undefined`, or one picked at run time is whatever Intl finds on the machine
  // rendering: the build server's for the markup and the reader's in the browser, which do
  // not agree. So the first argument must be a string literal, or `locale`: the site language's
  // (useSiteLocale), English's en-GB on the server and through hydration alike.
  const call = /\.toLocale(?:Date|Time)?String\(|new Intl\.(?:DateTimeFormat|NumberFormat)\(/g;
  const unnamed = (line: string) => [...line.matchAll(call)]
    .some((m) => !/^\s*(?:['"`]|locale\b)/.test(line.slice((m.index ?? 0) + m[0].length)));
  const offenders = STAGE_CODE.flatMap(files).flatMap((file) => fs.readFileSync(file, 'utf8').split('\n')
    .map((line, i) => (unnamed(line) ? `${file}:${i + 1}: ${line.trim()}` : null))
    .filter((hit): hit is string => !!hit));
  assert.deepEqual(offenders, [], 'pass a fixed locale, or the site language\'s `locale` (useSiteLocale)');
  // The check itself: it catches the line this replaced, and passes a named locale.
  assert.ok(unnamed("new Date(end * 1000).toLocaleDateString(mounted ? undefined : 'en-GB', {"));
  assert.ok(unnamed('x.toLocaleDateString(undefined, { day: "numeric" })'));
  assert.ok(unnamed('n.toLocaleString()'));
  assert.ok(!unnamed("new Date(end * 1000).toLocaleDateString('en-GB', { timeZone: 'UTC' })"));
  assert.ok(!unnamed("serverCalendarTime(date, server).toLocaleDateString(locale, { timeZone: 'UTC' })"));
  assert.ok(unnamed("date.toLocaleDateString(navigator.language)"));
});
