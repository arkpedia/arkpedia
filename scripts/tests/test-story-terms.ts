import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { knownTerms, storyMentions, termMode, topics, STORY_TERMS_KEY, STORY_TERM_MODE } from '../../lib/story/storyTerms';
import { collectCloudData } from '../../lib/cloud-account/data';

test('glossary projection matches the approved importer artifact and every alias resolves to one topic', () => {
  const data = readFileSync(new URL('../../lib/story/storyTermsData.json', import.meta.url));
  assert.equal(createHash('sha256').update(data).digest('hex'), '02d9323858fe6a028865b3c68b189e1156977d3fc3bb2bb47f1b47e51db6bba2');
  assert.equal(topics.size, 59);
  const languages = { en:'en', jp:'ja', kr:'ko', cn:'zh-Hans', tw:'zh-Hant' } as const;
  let count = 0;
  for (const topic of topics.values()) {
    for (const key of Object.keys(languages) as (keyof typeof languages)[]) {
      for (const name of topic.aliases[key]) {
        const text = '“' + name + '”';
        assert.deepEqual(storyMentions(text, languages[key]), [{ topic, start:1, end:text.length - 1 }]);
        count++;
      }
    }
  }
  assert.equal(count, 332);
});

test('matching respects phrase precedence, ordinary prose, punctuation and script boundaries', () => {
  const ids = (text:string, lang = 'en') => storyMentions(text, lang).map(({ topic }) => topic.id);
  assert.deepEqual(ids('Victorian, Terran, infected, reunion, yan, Artsy. Nobody named Guard or Doctor.'), []);
  assert.deepEqual(ids('“Lungmen Guard Department” — L.G.D. — Originium Arts — Catastrophe Messengers.'),
    ['lgd','lgd','arts','messenger']);
  assert.deepEqual(ids('🌐Terra. Terra’s cities, the Infected.'), ['terra','terra','infected']);
  assert.deepEqual(ids('未感染者と感染者、カステラ。ロドスへ。','ja'), ['infected','rhodes']);
  assert.deepEqual(ids('광석병과 비감염자가 아닌 감염자.','ko'), ['oripathy','infected']);
  assert.deepEqual(ids('龙门近卫局的源石技艺，非感染者。','zh-Hans'), ['lgd','arts']);
  assert.deepEqual(ids('烏薩斯與炎國。','zh-Hant'), ['ursus','yan']);
  assert.deepEqual(ids('A siesta. Columbian. Bolívarian. Karlan. Pinus. A young knight.'), []);
  assert.deepEqual(ids('Pinus Sylvestris Knightclub in the Grand Knight Territory.'),
    ['pinus-sylvestris','grand-knight']);
  assert.deepEqual(ids('サーミからリターニアへ。','ja'), ['sami','leithanien']);
  assert.deepEqual(ids('카란 무역과 림 빌리턴.','ko'), ['karlan-trade','rim-billiton']);
  assert.deepEqual(ids('红松与红松骑士团。','zh-Hans'), ['pinus-sylvestris']);
  assert.deepEqual(ids('倫蒂尼姆與多索雷斯。','zh-Hant'), ['londinium','dossoles']);
  assert.deepEqual(ids('A unit. Hunter. The Gang. Hall. Sea water. Sarkazian. Dublin. LMDs.'), []);
  assert.deepEqual(ids('Abyssal Hunters, Arts Units and Lungmen Dollars.'),
    ['abyssal-hunters','arts-unit','lmd']);
  assert.deepEqual(ids('ラテラーノ公証人役場とアーツユニット。','ja'), ['notarial-hall','arts-unit']);
  assert.deepEqual(ids('에기르와 더블린.','ko'), ['aegir','dublinn']);
  assert.deepEqual(ids('龙门币和无胄盟。','zh-Hans'), ['lmd','armorless-union']);
  assert.deepEqual(ids('薩卡茲與格蘭法洛。','zh-Hant'), ['sarkaz','gran-faro']);
  assert.deepEqual(ids('Terra', 'unknown'), []);
});

test('term settings retain only known, unique device-local IDs and stay out of cloud data', () => {
  assert.equal(termMode('invalid'), 'first');
  assert.equal(termMode('off'), 'off');
  assert.deepEqual(knownTerms('["terra","terra","__proto__","hidden row",null,7]'), ['terra']);
  assert.deepEqual(knownTerms('{"terra":"row 2"}'), []);
  assert.deepEqual(knownTerms('['), []);
  assert.deepEqual(knownTerms(' '.repeat(1024) + '["terra"]'), []);
  assert.deepEqual(knownTerms(JSON.stringify([...topics.keys()])), [...topics.keys()]);
  const reads:string[] = [];
  collectCloudData({ getItem(key) { reads.push(key); return null; } }, true);
  assert.ok(!reads.includes(STORY_TERMS_KEY) && !reads.includes(STORY_TERM_MODE));
});
