import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readFileUnlock, readPrerequisite, readUpgrade } from '../../lib/operators/recordLines';
import { OPERATOR_TEXT } from '../../components/operators/strings';
import { formatMessage } from '../../lib/i18n/siteText';

test('promotion prerequisites read as levels with the operator named', () => {
  assert.deepEqual(readPrerequisite('Raise Shaw to Elite 1 Level 60.'), { kind: 'level', name: 'Shaw', elite: 1, level: 60 });
  assert.deepEqual(readPrerequisite('Raise Amiya (Guard) to Level 50.'), { kind: 'level', name: 'Amiya (Guard)', elite: null, level: 50 });
  assert.deepEqual(readPrerequisite('Level 45'), { kind: 'level', name: null, elite: null, level: 45 });
  assert.deepEqual(readPrerequisite('Something else'), { kind: 'text', text: 'Something else' });
});

test('upgrade lines read as kinds; one record line may hold two', () => {
  assert.deepEqual(readUpgrade('DP cost +2 .'), [{ kind: 'dp', amount: 2 }]);
  assert.deepEqual(readUpgrade('Maximum attributes increased. DP cost +1 .'), [{ kind: 'attributes' }, { kind: 'dp', amount: 1 }]);
  assert.deepEqual(readUpgrade('New skill: Spirit Burst .'), [{ kind: 'skill', name: 'Spirit Burst' }]);
  assert.deepEqual(readUpgrade('New talents : Mana Shield .'), [{ kind: 'talent', name: 'Mana Shield' }]);
  assert.deepEqual(readUpgrade("Healing Boost becomes Pegasus's Halo ."), [{ kind: 'becomes', from: 'Healing Boost', to: "Pegasus's Halo" }]);
  assert.deepEqual(readUpgrade('Serious Mode improved.'), [{ kind: 'improved', name: 'Serious Mode' }]);
  assert.deepEqual(readUpgrade('Block count +1 .'), [{ kind: 'block', amount: 1 }]);
});

test('file unlocks read as kinds', () => {
  assert.deepEqual(readFileUnlock('Unlocked at 25 trust'), { kind: 'trust', trust: 25 });
  assert.deepEqual(readFileUnlock('FAVOR 50'), { kind: 'trust', trust: 50 });
  assert.deepEqual(readFileUnlock('Unlocked at E2'), { kind: 'elite', elite: 2 });
  assert.deepEqual(readFileUnlock('Have at least 25% Trust with Aegis'), { kind: 'trustWith', trust: 25, operator: 'Aegis', atLeast: true });
  assert.deepEqual(readFileUnlock('AWAKE 2;1'), { kind: 'text', text: 'AWAKE 2;1' });
});

/** Every line the records hold, worded back in English, reads as the record wrote it, give or
 *  take the stray space before a full stop and a missing full stop, which the records vary in. */
test('English wording of every record line matches the record', () => {
  const m = OPERATOR_TEXT.messages;
  const en = (key: keyof typeof m, params: Record<string, string | number> = {}) => formatMessage(m[key], params, 'en');
  const tidy = (line: string) => line.replace(/\s+\./g, '.').replace(/\.$/, '');
  const same = (a: string, b: string) => tidy(a.replace('atributes', 'attributes').replace('New talents :', 'New talent:').replace('Block count', 'Block')) === tidy(b);
  const dirs = fs.readdirSync('data').filter(dir => /^operators-\dstar$/.test(dir));
  let lines = 0;
  for (const dir of dirs) {
    for (const file of fs.readdirSync(path.join('data', dir)).filter(name => name.endsWith('.json'))) {
      const record = JSON.parse(fs.readFileSync(path.join('data', dir, file), 'utf8')) as { promotion?: { prerequisite?: string; upgrades?: string[] }[]; files?: { unlock?: string }[] };
      for (const tier of record.promotion ?? []) {
        if (tier.prerequisite) {
          const line = readPrerequisite(tier.prerequisite);
          const worded = line.kind === 'text' ? line.text
            : en(line.name ? (line.elite == null ? 'promotion.level' : 'promotion.eliteLevel') : (line.elite == null ? 'promotion.levelOnly' : 'promotion.eliteLevelOnly'), { name: line.name ?? '', elite: line.elite ?? 0, level: line.level });
          assert.ok(same(tier.prerequisite.trim(), worded), `${file}: ${tier.prerequisite} → ${worded}`);
          lines += 1;
        }
        for (const upgrade of tier.upgrades ?? []) {
          const worded = readUpgrade(upgrade).map(line => {
            switch (line.kind) {
              case 'dp': case 'block': return en(`promotion.${line.kind}`, { amount: line.amount });
              case 'skill': case 'talent': case 'improved': return en(`promotion.${line.kind}`, { name: line.name });
              case 'becomes': return en('promotion.becomes', { from: line.from, to: line.to });
              case 'text': return line.text;
              default: return en(`promotion.${line.kind}`);
            }
          }).join(' ');
          assert.ok(same(upgrade.trim(), worded), `${file}: ${upgrade} → ${worded}`);
          lines += 1;
        }
      }
    }
  }
  assert.ok(lines > 1000, `read ${lines} lines`);
});
