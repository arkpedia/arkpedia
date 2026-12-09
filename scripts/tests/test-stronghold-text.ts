import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { STRONGHOLD_TEXT } from '../../components/gamemodes/strings';
import { LANGUAGES, pickerLanguage, pickerText } from '../../components/gamemodes/strongholdCompanionText';
import { POOL_NEEDS } from '../../lib/gamemodes/plannerNeeds';
import { COPIERS } from '../../lib/gamemodes/strongholdOpening';
import { translationProblem } from '../../lib/i18n/siteText';
import { STARTER_LANGUAGES } from '../../lib/i18n/languages';

const messages = STRONGHOLD_TEXT.messages as Record<string, string>;

test('the companion reads the site language unless its own picker names another', () => {
  // The site's languages map onto the picker's codes where the picker has them.
  assert.equal(pickerLanguage('en'), 'en');
  assert.equal(pickerLanguage('ja'), 'ja');
  assert.equal(pickerLanguage('zh-CN'), 'zh');
  // The picker's Chinese is Simplified: Traditional Chinese readers keep the site's own text.
  assert.equal(pickerLanguage('zh-TW'), 'en');
  for (const lang of STARTER_LANGUAGES) assert.ok(LANGUAGES.some((l) => l.code === pickerLanguage(lang)), lang);
});

test('the picker\'s tables are keyed by the catalogue and fit its English', () => {
  const source = fs.readFileSync('components/gamemodes/strongholdCompanionText.ts', 'utf8');
  const keys = new Set([...source.matchAll(/'([a-z]+\.[A-Za-z0-9.]+)':/g)].map((m) => m[1]));
  assert.ok(keys.size >= 20, `only ${keys.size} keys read from the tables`);
  for (const key of keys) assert.ok(key in messages, `${key} is not a companion message`);
  for (const { code } of LANGUAGES) {
    for (const key of keys) {
      const own = pickerText(code, key);
      if (own !== undefined) assert.equal(translationProblem(messages[key], own), null, `${code} ${key}`);
    }
  }
  // German has a table and no site language: what the picker is for.
  assert.equal(pickerText('de', 'button.setup'), 'Setup');
  assert.equal(pickerText('de', 'tip.core.yan'), undefined);
});

test('every kind a Stronghold helper returns has its words', () => {
  for (const need of POOL_NEEDS) assert.ok(`needs.${need}` in messages, need);
  for (const copier of COPIERS) assert.ok(`copier.${copier.does}` in messages, copier.operator);
  // A tip for each band the guide writes one for; the reactive tips by the ids the page keys them.
  for (const tier of ['I', 'II', 'III', 'IV']) assert.ok(`tip.tier.${tier}` in messages, tier);
  for (const id of ['star-1', 'star-2', 'locked', 'unlocked']) assert.ok(`tip.${id.replace('-', '')}` in messages, id);
});

test('record names reach the reader through the display hook, never as raw keys', () => {
  const source = fs.readFileSync('components/gamemodes/StrongholdCompanion.tsx', 'utf8');
  // A record name printed as a label, or handed to a message as its name.
  const raw = [
    ...source.matchAll(/className="gm-co-(?:labelname|threatname)">\{(?!names\.)[^}]*\}/g),
    ...[...source.matchAll(/\btr\('[\w.]+', \{([^}]*)\}/g)].flatMap((call) =>
      [...call[1].matchAll(/\b(?:operator|copier|alliance|core|boss|pool|leader): (?!names\.)[^,]+/g)]),
  ].map((m) => m[0]);
  assert.deepEqual(raw, [], 'wrap each in names.operator / names.alliance / names.pool / names.boss / names.strategy (useStrongholdNames)');
});
