// node --import tsx scripts/audits/dps-related-mechanics.ts [path to {en,cn}/*_table.json]
// Requires the same prepared records and generated roster as audit-dps-timeline.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Profile } from '../../lib/dps/calculator';
import { damageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { getAllOperators } from '../../lib/operators/operators';
import { getSkillList } from '../../lib/operators/operatorTypes';

const dir = '.cache/dps-timeline';
mkdirSync(dir, { recursive: true });
const profiles = mergeCalculatorProfiles(JSON.parse(readFileSync('public/dps-roster.json', 'utf8')), archive.operators as unknown as Profile[]);
const records = new Map(getAllOperators().map(o => [o.internalName?.split('_').at(-1), o]));
assert.equal(records.size, profiles.length);
const target = { ...initialTarget, def: 400, res: 20 };
const sources: { lang: string; id: string; part: string; text: string; signals: string[] }[] = [];
const files: string[] = [];
const patterns = {
  dying: /ba\.dying\b|critically[ -]wound|重伤/i,
  near: /wound|lethal|fatal|would (?:be )?(?:die|defeat)|(?:with|below|to|leave) (?:only )?1 HP|致命|濒死|保留1|保留一点/i,
  bind: /ba\.root\b|\b(?:binds?|binding|bound|rooted)\b|束缚/i,
  exclusion: /not (?:attack|target)|only (?:attack|target)|no longer (?:attack|target)|不再攻击|不攻击|仅攻击|不会攻击/i,
  store: /stored|charges? (?:can|may)|储存|蓄能/i,
  health: /\bHP\b|生命|血量/i,
};
function add(lang: string, id: string, part: string, text: string | null) {
  text = text?.replace(/\s+/g, ' ').trim() ?? '';
  // Keep the canonical effects even where localizations omit the name.
  const plain = text.replace(/<\$ba\.(root|dying)>/g, ' ba.$1 ').replace(/<[^>]+>/g, '');
  const signals = Object.entries(patterns).filter(([, p]) => p.test(plain)).map(([s]) => s);
  sources.push({ lang, id, part, text, signals });
}

function upstream(root: string, lang: string) {
  function table(key: string) {
    const path = lang + '/' + key + '_table.json';
    const data = readFileSync(root + '/' + path);
    files.push('- ' + path + ' SHA-256 ' + createHash('sha256').update(data).digest('hex'));
    return JSON.parse(data.toString());
  }
  const chars = { ...table('character'), ...table('char_patch').patchChars };
  const skill = table('skill'), equip = table('battle_equip');
  const seen = new Set<string>();
  for (const key of Object.keys(chars)) {
    const id = key.split('_').at(-1)!;
    if (!key.startsWith('char_') || !records.has(id)) continue;
    seen.add(id);
    function visit(part: string, value: unknown) {
      if (!value || typeof value !== 'object') return;
      for (const [name, child] of Object.entries(value)) {
        const scope = part + '.' + name;
        if (/descrip/i.test(name) && typeof child === 'string') add(lang, id, scope, child);
        else visit(scope, child);
      }
    }
    const c = chars[key];
    visit('trait', { description: c.description, trait: c.trait });
    visit('talents', c.talents);
    for (const [i, s] of Object.values<{ skillId: string }>(c.skills).entries()) visit('S' + (i + 1), skill[s.skillId].levels);
    for (const module of Object.keys(equip)) if (module.endsWith('_' + id)) visit(module, equip[module]);
  }
  files.push('- ' + lang + ' character keys matched ' + seen.size + '/' + profiles.length
    + '. Missing ' + (profiles.filter(p => !seen.has(p.id)).map(p => p.id).join(', ') || 'none') + '.');
}
const languages = ['app'];
if (process.argv[2]) {
  for (const lang of ['en', 'cn']) {
    upstream(process.argv[2], lang);
    languages.push(lang);
  }
}

const runs: {
  id: string; slot: number; rank: number; mod: number; stage: number;
  timeline: boolean; manual: boolean; hpGate: boolean; wound: boolean; bind: boolean;
  woundedAt?: number; defeatedAt?: number;
}[] = [];
let skills = 0, ranks = 0, stages = 0;
const wounds = ['ju', 'lolxh', 'saga'];
for (const p of profiles) {
  const o = records.get(p.id);
  assert(o, p.id);
  const list = getSkillList(o);
  assert.equal(list.length, p.skills.length, p.id);
  skills += list.length;
  const row = (part: string, text: string | null) => add('app', p.id, part, text);
  if (typeof o.trait === 'string') row('trait', o.trait);
  else for (const [stage, text] of Object.entries(o.trait ?? {})) row('trait ' + stage, text);
  o.talents?.forEach((t, i) => t.rows.forEach((r, j) => row('T' + (i + 1) + '.' + (j + 1), r.description)));
  o.modules?.forEach(m => m.stages.forEach((s, i) => {
    row(m.name + ' Lv' + (i + 1), s.effectText);
    stages++;
  }));
  list.forEach((s, i) => {
    assert.equal(s.levels.length, p.skills[i].ranks.length, p.id);
    s.levels.forEach((r, j) => row('S' + (i + 1) + '.' + (j + 1), r.description));
    ranks += s.levels.length;
  });
  const mods = [{ mod: -1, stage: 0 }];
  [p.module, p.alternateModule, p.thirdModule].forEach((m, mod) =>
    m?.stages.forEach((_, i) => mods.push({ mod, stage: i + 1 })));
  for (const { mod, stage } of mods) {
    for (const skill of [{ slot: 0, ranks: [null] }, ...p.skills]) {
      for (let rank = 1; rank <= skill.ranks.length; rank++) {
        const { slot } = skill;
        const build = normalize({ ...createBuild(p, 1), skill: slot, rank, stage, alternateModule: mod === 1, thirdModule: mod === 2 });
        assert(build.skill === slot && build.rank === rank && build.stage === stage, p.id);
        const calculation = calculate(build, target);
        const model = damageTimeline(build, target, calculation);
        const ramp = model?.ramp;
        const hp = wounds.includes(p.id) && simulateEnemyHp({ build, target, maxHp: 50, duration: 30, activation: 0 });
        runs.push({ id: p.id, slot, rank, mod, stage, timeline: !!model, manual: !!ramp?.manualTrigger,
          hpGate: !!ramp?.trackHp, wound: !!ramp?.wound, bind: !!ramp?.indigo,
          woundedAt: hp ? hp.phases.find(s => s.state === 'wounded')?.start : undefined,
          defeatedAt: hp ? hp.defeatedAt : undefined });
      }
    }
  }
}
function jsonl(name: string, rows: unknown[]) {
  writeFileSync(dir + '/related-' + name + '.jsonl', rows.map(row => JSON.stringify(row)).join('\n') + '\n');
}
jsonl('sources', sources);
jsonl('builds', runs);
function distinct(values: string[]) { return [...new Set(values)].sort(); }
function matches(signal: string, lang?: string) {
  return sources.filter(s => (!lang || s.lang === lang) && s.signals.includes(signal));
}
for (const lang of languages) {
  console.log(lang, 'dying', distinct(matches('dying', lang).map(s => s.id)), 'bind', distinct(matches('bind', lang).map(s => s.id)).join(' '));
}
const bindReview: Record<string, string> = {
  indigo: 'Only Bind refusal. Basic, S1 and S2 can bank attacks on missed opportunities from E1. S2 adds half-second field ticks on Bound enemies.',
  hodrer: 'Hoederer T1 and CRU-Y amplify hits on Stunned or Bound enemies. No self-Bind. Uncontrolled baseline.',
  qiubai: 'T1 bonus on Slow or Bind, LOR-X bonus for both. T2 and LOR-Y can inflict Bind. S1 detonates on expiry. Selected control does not provide a random Bind history.',
  talr: 'Figurino S2 stops ordinary attacks and ticks on Bound victims. Continued control and DP supply are conditional.',
  phatm2: 'Tragodia S1 enhances Nervous Impairment during Bind. Elemental buildup is separate from direct HP loss.',
  almond: 'S2 traction hook holds one victim. Continued contact is a placement assumption.',
  poca: 'S3 harpoons hold the heaviest targets. No separate weight or escape timeline.',
  glady: 'S3 tornado anchors on a Bound victim. Additional enemies depend on placement.',
  rfrost: 'S2 mat contact and an in-range follow-up. Mat timing is manual.',
};
const otherBinds = 'aosta billro cerber cetsyr doroth ethan frostl glacus headb2 ines kichi ling mgllan mizuki mlyss phatom ray renatu robin'.split(' ');
const bindIds = distinct(matches('bind').map(s => s.id));
const gates = 'absin cuttle prove delphn ju'.split(' ');
const reviewed = distinct([...bindIds, ...wounds, ...gates,
  ...'veen hamoni ebnhlz iris logos makoto demetr dusk crow necras ghost2 varkis pasngr puzzle slbell vodfox heyak bpipe sddrag vigna chen3 etlchi'.split(' '),
  ...runs.filter(r => r.manual || r.hpGate).map(r => r.id)]);
const summarize = (flag: 'manual' | 'hpGate' | 'wound' | 'bind') => distinct(runs.filter(r => r[flag]).map(r => r.id + ':' + r.slot)).join(', ');
const sourceIds = (lang: string, signal: string) => distinct(matches(signal, lang).map(s => s.id));
const slot = (n: number) => n ? 'S' + n : 'Basic';
const report = [
  '# Wounds, Bind and attack eligibility',
  '',
  'Reproduce with node --import tsx scripts/audits/dps-related-mechanics.ts [directory containing en/ and cn/ tables].',
  'The optional tables are read locally. Their hashes identify the input bytes. Without them the check covers prepared app records only.',
  '',
  profiles.length + ' operators, ' + skills + ' skills, ' + ranks + ' skill ranks, ' + stages + ' source module stages.',
  runs.length + ' normalized builds with Basic and every skill rank, no module and every selectable module stage. Maximum promotion, default potential and scenario, one enemy, 400 DEF and 20 RES.',
  'related-sources.jsonl retains every trait, talent row, rank description and module effect, including zero matches. Upstream rows include patch characters and module overrides.',
  'related-builds.jsonl retains each calculation by id, slot (0 means Basic), rank and module (-1 means none). A Timeline result can cover a partial or conditional source. It does not prove a dynamic gate.',
  '',
  '## Source checks',
  '',
  '| Source | Rows | Critically Wounded IDs | Bind IDs |',
  '| --- | ---: | --- | --- |',
  ...languages.map(lang => '| ' + [lang, sources.filter(s => s.lang === lang).length, sourceIds(lang, 'dying').join(', '), sourceIds(lang, 'bind').join(', ')].join(' | ') + ' |'),
  '',
  'The canonical tags ba.dying and ba.root were checked alongside EN and CN effect wording and broader lethal, wound, exclusion, stored-charge and HP language. Descriptions by source identify candidates. The dispositions below distinguish their mechanics.',
  'Near matches to wound or survival language include ' + distinct(matches('near').map(s => s.id)).join(', ') + '.',
  'Taraxacum S1 heals wounded allies. Surtr T2 and Specter S2 protect their own HP. Silence the Paradigmatic S3 protects allies. Dollkeeper substitution and devices losing HP are separate effects. Generic kill bonuses do not require Critically Wounded.',
  '',
  '## Lethal hit and wounded victim',
  '',
  'Ju, Luo Xiaohei and Saga inflict Critically Wounded from T1, including Basic. When a hit leaves 1 HP or less the victim stays at 1 HP, ordinary targeting stops and natural expiry takes 10 seconds. Only Saga S2 explicitly executes the status. Saga S1 generates DP while ordinary attacks continue.',
  'The actual killer gains 1 SP, raised to 2 by the upgraded talent text on SIE-X (Ju), LOR-Y (Luo) and SOL-X (Saga) Lv2/3. Those stages add 8/12%, 8/12% and 10/15% damage respectively below half HP. Natural expiry grants no killer SP. No ally intervention, team SP distribution, movement or independent secondary HP bars are inferred.',
  'Below half HP, Ju S2 adds one delayed strike on a victim, Luo S2 adds a rank-dependent DEF-ignoring strike, and Saga S3 adds a swing. These bonuses are distinct from Ju S1 eligibility.',
  '',
  'Single activation at zero against a fresh 50 HP enemy. The times below are observed for the highest rank without a module. Ju S1 waits because the victim starts over half HP.',
  '',
  '| Operator | Action | Wounded at (s) | Defeat (s) | Probes across ranks and modules |',
  '| --- | --- | ---: | ---: | ---: |',
  ...runs.filter(r => wounds.includes(r.id) && r.mod < 0 && r.rank === (profiles.find(p => p.id === r.id)!.skills.find(s => s.slot === r.slot)?.ranks.length ?? 1))
    .map(r => '| ' + [r.id, slot(r.slot), r.woundedAt?.toFixed(3) ?? '—', r.defeatedAt?.toFixed(3) ?? '—', runs.filter(x => x.id === r.id && x.slot === r.slot).length].join(' | ') + ' |'),
  '',
  '## Bind and storage',
  '',
  bindIds.length + ' operators have Bind wording across these sources. Only Indigo explicitly excludes Bound targets.',
  '',
  'Bind immobilizes. It does not mean blocked by an operator. Kal’tsit S2/S3 use ba.binding for the tie to Mon3tr. The EN and CN sample can differ in roster coverage, including renatu S2 in CN.',
  'Indigo uses expected probabilities for one target. E1/E2 base chances are 12/18%, with +2 points at potential 5. Module changes affect capacity and the talent. A forced Bound S2 assumes sustained outside control. Enemy motion, immunity, retargets and other operators’ proc sequences need additional inputs.',
  '',
  '| Operator | App matches | Scope |',
  '| --- | --- | --- |',
  ...bindIds.map(id => {
    const parts = distinct(matches('bind', 'app').filter(s => s.id === id).map(s => s.part.replace(/\.\d+$/, '').replace(/: .* Lv/, ' Lv')));
    return '| ' + [profiles.find(p => p.id === id)!.name, parts.join(', '), bindReview[id] ?? (otherBinds.includes(id)
      ? 'Can apply Bind. No separate Bound-target refusal or charge gate.' : 'Review required.')].join(' | ') + ' |';
  }),
  '',
  'Other Mystic Casters also store attacks when idle. Do not transfer Indigo’s Bind rules to them.',
  '',
  '- Viy T2 and MSC-Y describe a five-second damage effect that excludes its target. EN requires a stored attack. Three charges can combine into Transposed Energy. CN describes attacks and stored energy together. The no-storage S2 ramp does not simulate those releases, exclusions or recharge.',
  '- Harmonie S2 shoots only blocked targets. Her water pool affects ground enemies separately. The eligible baseline assumes continuous blocking.',
  '- Ebenholz S3 only targets elites or bosses. His special extra stored charge is also restricted to them. S2 requires manual Remnant contact.',
  '- Iris S2 uses Sleep and wake-up damage. Delphine uses HP eligibility and selected stored attacks. Neither is a Bound-target refusal.',
  '',
  '## HP, executions and external events',
  '',
  '- Hard enemy HP cutoffs apply to Ju S1 and Absinthe S2 above 50%, Provence S2 above 80%, and Andreana S2 and Delphine S2 below 50%. Equality is eligible. Delphine’s already-applied damage can continue. With no HP history a selected eligible scenario cannot predict crossings.',
  '- Absinthe T1 amplifies damage below 40% or 50% with the upgraded module. Delphine T1 rewards targets above 80%. Provence S1 scales with lost HP. Dusk S2 and La Pluma S2 gain damage below half. These effects need no wound.',
  '- Logos S1 uses a remaining-HP threshold based on ATK and a separate transfer to another enemy. Makoto S2 needs a Fear/HP condition. Check contactSchedules for selected execution estimates. An ordinary surviving-target rate does not imply automatic execution or transfer.',
  '- Bellone scales on enemy HP. Mizuki T2 checks for any enemy below half in range. Necrass T2 checks enemy HP for herself and summons. Pramanix and Shamare apply low-HP Fragile. Passenger has a timed high-HP bonus. Puzzle checks full HP for SP. Ho’olheyak and CHG-Y modules add threshold effects. Multiple enemies, SP and outside recipients cannot be derived from one bar.',
  '- Ch’en the Dawnstreak S3 prices a current-HP wave. Heart Candles on etlchi S3 involve target selection and transfers. Priority by highest or lowest HP differs from refusing a target.',
  '- Specter the Unchained S3 and Varkis compare both health pools. Musha personal HP effects, Saga T2 defensive recovery, and healing allies below an HP threshold are not enemy HP gates.',
  '',
  '## Observed Timeline scope',
  '',
  'Flags are engine hooks at the tested defaults, not an exhaustive claim about all branches or passive bonuses. Bellone also uses a separate HP path. A manual contact assumes one eligible external event and does not schedule repeat triggers.',
  '',
  '- Wound hook ' + summarize('wound'),
  '- Bind and stored-attack hook ' + summarize('bind'),
  '- Tracked HP hook ' + summarize('hpGate'),
  '- Manual event only ' + summarize('manual'),
  '',
  'Counts below give Timeline results over builds tried. Each slot includes every rank and selectable module stage. A zero can include utility or healing.',
  '',
  '| Operator | ID | Timeline results |',
  '| --- | --- | --- |',
  ...reviewed.map(id => {
    const profile = profiles.find(p => p.id === id)!;
    const builds = runs.filter(r => r.id === id);
    return '| ' + [profile.name, id, [0, ...profile.skills.map(s => s.slot)].map(index => {
      const rows = builds.filter(r => r.slot === index);
      return slot(index) + ' ' + rows.filter(r => r.timeline).length + '/' + rows.length;
    }).join(', ')].join(' | ') + ' |';
  }),
  '',
  '## Optional upstream inputs',
  '',
  ...(files.length ? files : ['Local app records only.']),
];
writeFileSync(dir + '/related-mechanics.md', report.join('\n') + '\n');
console.log(report[5], report[6]);
for (const lang of languages) assert.deepEqual(sourceIds(lang, 'dying'), wounds, lang);
assert.deepEqual(distinct(matches('dying').filter(s => /^S\d/.test(s.part)).map(s => s.id + ':' + s.part.split('.')[0])), ['saga:S2']);
assert.deepEqual(bindIds, distinct([...Object.keys(bindReview), ...otherBinds]), 'Review new Bind sources');
for (const r of runs) {
  assert.equal(r.wound, wounds.includes(r.id), r.id);
  assert.equal(r.bind, r.id === 'indigo', r.id);
  if (!r.wound) continue;
  if (r.id === 'ju' && r.slot === 1) {
    assert.equal(r.woundedAt, undefined);
    assert.equal(r.defeatedAt, undefined);
  } else {
    assert(r.woundedAt !== undefined && r.defeatedAt !== undefined, r.id);
    const wait = r.id === 'saga' && r.slot === 2 ? .7 : 10;
    assert(Math.abs(r.defeatedAt - r.woundedAt - wait) < 1e-6, r.id);
  }
}
