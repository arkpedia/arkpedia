import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { calculate, createBuild, initialTarget, normalize, type Profile } from '../../lib/dps/calculator';
import { simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { ordinaryAttack, skillScope } from './dps-skill-scope';

// The 61 unavailable skill slots on #447. Group by the *first useful*
// damage trace for an isolated operator. Count each slot exactly once.
// The last group still lacks a supported skill trace.
const groups = {
  pause: {
    title: 'Attack pauses',
    plan: 'Each of these skills explicitly stops attacks. The snapshot shows ordinary attacks outside the channel. Timeline suspends attacks and offensive SP gain during the rank-specific window. Allied damage is excluded.',
  },
  basic: {
    title: 'Uninterrupted ordinary attacks',
    plan: 'Ordinary hits continue across these skills. The model assumes the original operator stays alive and in contact under the selected combat conditions. Separate summons, ally effects, defensive benefits and DP are excluded.',
  },
  personal: {
    title: 'Personal combat effects',
    plan: 'The attack schedule or damage changes with operator-specific conditions. These effects apply to ordinary hits. Activation alone does not cause a strike.',
  },
  encounter: {
    title: 'Deferred pending a recipient or encounter event',
    plan: 'Expose a named scenario only when the required recipient, incoming hit, movement or placement is known. Some can still show Basic under restricted assumptions. Avoid inferring a teammate’s damage, a kill or a trigger time from skill readiness alone.',
  },
};

export const unmodeledReview: Record<string, [keyof typeof groups, string]> = {
  'bison:2': ['pause', 'Suspend attacks during Intensified Defense. Taunt and adjacent DEF have no damage event.'],
  'cathy:2': ['pause', 'Stop Catherine’s attacks. Device Barrier replenishment belongs to its recipient.'],
  'chilc:1': ['pause', 'Pause for Lockpicks after the required attacks. Resume offensive recovery afterward. The random DP grant is independent of damage.'],
  'skgoat:2': ['pause', 'Replace attacks with non-damaging Slow pulses. Keep the Arts attacks outside the window.'],
  'elysm:1': ['pause', 'Use the Support γ channel. Sniper ASPD benefits allies.'],
  'elysm:2': ['pause', 'Use Monitor’s own duration. Locked enemies lose DEF but Elysium stops attacking.'],
  'zebra:2': ['pause', 'Stop attacks for the rank’s camouflage duration. Reacquisition assumes the target stayed in range.'],
  'jcinta:1': ['pause', 'Use the shared Support γ channel. Anti-Air Sanctuary only mitigates incoming damage.'],
  'myrtle:1': ['pause', 'Use the Support β channel. Passive Vanguard regeneration is a separate healing source.'],
  'robrta:2': ['pause', 'Pause for the Modeler recharge. Restocking at the end adds no hit.'],
  'sleach:1': ['pause', 'Pause for Support γ. Basic excludes the banner’s ASPD bonus outside the channel.'],
  'wanqin:1': ['pause', 'Pause for Support γ. The adjacent HP buff does not change personal damage.'],

  'glaze:1': ['basic', 'Keep a target already in range. The extended range and Slow need no extra bullet. Basic excludes the distance-based module bonus.'],
  'beagle:1': ['basic', 'DEF Up α changes incoming damage only. Beagle has seven ranks.'],
  'bison:1': ['basic', 'Keep attacks during DEF Up γ. Only S2 explicitly stops them.'],
  'bubble:1': ['basic', 'DEF Up β has no retaliation. Keep the incoming-hit damage rule exclusive to S2.'],
  'cement:2': ['basic', 'Assume blocking. The model fixes the defensive window at its full duration. Losing DEF stacks on hits does not change attack damage.'],
  'chiave:1': ['basic', 'Charge γ grants DP instantly. The timeline adds no Robot-dependent ATK beyond Basic.'],
  'closur:1': ['basic', 'Hold the reinforcement block state fixed. Shield and increasing DP yields do not add attacks by Closure.'],
  'blackd:1': ['basic', 'Continue through the instant Charge β grant. Basic excludes the module’s blocking bonus.'],
  'blackd:2': ['basic', 'Continue through both the immediate and gradual DP gains. The duration adds DEF. Basic excludes the module’s blocking bonus.'],
  'moeshd:1': ['basic', 'The automatically activated DEF and talent boost prevent incoming damage. They do not counterattack.'],
  'snakek:1': ['basic', 'Treat DEF Up β as a defensive buff. Avoid importing S2’s attack pause.'],
  'deepcl:2': ['basic', 'Keep Deepcolor’s Arts attacks on a reachable target. Exclude independently placed Tentacles and allied dodge.'],
  'fang:1': ['basic', 'Keep the attack cadence through Charge α. Use seven ranks and no module.'],
  'grani:1': ['basic', 'DEF Up γ leaves basic attacks in place. The Vanguard dodge talent does not deal damage.'],
  'gravel:1': ['basic', 'Begin at deployment. Decaying DEF does not change the attack sequence.'],
  'gravel:2': ['basic', 'Begin at deployment. The decaying Barrier affects incoming hits only.'],
  'rfalcn:1': ['basic', 'Use ordinary attacks through Charge γ. The timeline adds no talent critical hits beyond Basic.'],
  'liskam:1': ['basic', 'Keep firing while waiting for the blocked hit. Showing actual shield and SP times would require an incoming-hit schedule.'],
  'mgllan:1': ['basic', 'Use Magallan’s own Arts attacks. Slow, Bind and drone recall do not imply drone damage.'],
  'makiri:1': ['basic', 'Continue on the field. Both immediate DP and the waiting-zone discount affect deployment.'],
  'yak:2': ['basic', 'Keep attacks through the HP, DEF and RES buff.'],
  'mudrok:1': ['basic', 'Keep the selected module conditions during DEF Up γ. Exclude shield recovery and S2’s counter.'],
  'phatom:1': ['basic', 'Begin at deployment with Phantom alone. A clone would need its own placement and attack clock.'],
  'buildr:1': ['basic', 'Charge γ grants immediate DP. The later HP bonus changes no attack.'],
  'scave:1': ['basic', 'Continue attacks through the instant DP grant. Nearby ally and blocking conditions affect damage only if Basic accounts for them.'],
  'yuki:1': ['basic', 'Use unchanged splash and interval on enemies already in range. The extra tiles do not imply additional hits.'],
  'siege:1': ['basic', 'Charge γ grants DP. The timeline uses only the Vanguard buffs included in Basic and assumes no nearby defeats.'],
  'svash2:1': ['basic', 'Use field attacks only. The waiting-zone discount and deployment Barrier benefit a different operator.'],
  'swire:1': ['basic', 'Keep Instructor attacks. The amplified ATK aura targets nearby melee allies.'],
  'texas:1': ['basic', 'Charge γ generates DP. A skill-damage module bonus cannot turn it into damage.'],
  'vrdant:1': ['basic', 'Apply the passive HP and RES assumption only to the living original. Substitution needs a defeat event.'],
  'branch:1': ['basic', 'Hold the original attack rate. Incoming hits govern defensive SP. The skill-end self-heal belongs in healing.'],
  'mortis:1': ['basic', 'Keep Mutsumi attacking while alive. Stop on defeat if simulated, since her Substitute can block but cannot attack.'],
  'headbr:1': ['basic', 'Keep ordinary attacks with fixed blocking. Both the deployment discount and Charge γ affect DP.'],

  'aurora:1': ['personal', 'Apply post-skill Stun and the off-skill rest at or below half SP once unlocked. Model blocking and module-dependent recovery without adding overlapping pauses twice.'],
  'brownb:1': ['personal', 'Carry the five-stack same-target talent through passive dodge. Assume uninterrupted contact with one target and use the selected HP condition for module ASPD.'],
  'blitz:1': ['personal', 'The flash deals no direct damage. Apply the talent only during Stun. Use the selected immunity and a four-cast limit.'],
  'mantic:1': ['personal', 'Slow adds no damage. Apply the invisibility multiplier to the opener, then restore it only after the talent’s idle interval.'],
  'slbell:2': ['personal', 'Apply rank-specific RES reduction before Arts mitigation. Reuse the below-40% Fragile check and promotion-dependent target cap. DEF loss matters to physical allies.'],
  'sophia:1': ['personal', 'Apply half of the amplified ASPD bonus at two Block and the full bonus at three. Check whether Whislash herself blocks the target. Recompute attack frames without importing S2’s extra targets.'],

  'alanna:1': ['encounter', 'Specify the Support Device recipient and uptime. Apply ASPD and DEF ignore to that recipient only. Leave Alanna at Basic without a device.'],
  'cairn:1': ['encounter', 'S1 adds HP. Basic currently returns a blocked-enemy Nervous Impairment tick. Verify ordinary strikes separately and require continuous blocking, a gauge and fallout rules before counting burst damage.'],
  'forcer:1': ['encounter', 'Replace the next attack with a push. Confirm release timing and target return to range. Wall Stun and a possible pit kill have no listed damage value.'],
  'forcer:2': ['encounter', 'Model the manual displacement and attack interruption separately. Facing, collisions and return to range determine later hits. Do not add push damage.'],
  'flamtl:1': ['encounter', 'Supply the next physical incoming attack for the guaranteed dodge. Consume the talent once on the following attack with the actual blocked count and module multiplier.'],
  'vodfox:2': ['encounter', 'Continue Arts attacks with the Fragile threshold. Tag doll placement separately from stocking. Affected allies need positions and physical hits to benefit from reduced DEF.'],
  'yukari:2': ['encounter', 'Select Trigger recipients and their skill times to calculate Arts Abundance. Check the skill-end heal separately. Do not assign the allied buff to Yukari’s own attacks by default.'],
  'tocka:1': ['encounter', 'On successful Trigger application at E2, arm the next splash attack and timed Arts damage. The ally being attacked consumes the Trigger for Barrier, Stun and talent recovery.'],
  'tocka:2': ['encounter', 'Arm the same E2 next attack on application. Track recipient skill readiness separately for ASPD, automatic activation and talent recovery. Never grant the recipient’s ASPD to the caster by default.'],
};

interface Slot {
  id: string;
  slot: number;
  timeline: string;
  total: number | null;
}

const keyOf = (row: Slot) => row.id + ':' + row.slot;
const defenses = [[0, 0], [400, 20], [1000, 70]];
const maxHp = 100_000_000;
const duration = 45;

// Reuse the exact rank and module selections from the full audit. Changing only
// the selected skill to Basic deliberately repeats identical Basic builds.
export function reviewUnmodeled(
  profiles: Profile[],
  rows: (Slot & { rank: number; module: string | null; stage: number; highest: boolean })[],
  multiple: Slot[],
) {
  const keys = Object.keys(unmodeledReview).sort();
  // Sorted unique id:slot lines, no trailing newline, from #447 (78f4590ed).
  assert.equal(createHash('sha256').update(keys.join('\n')).digest('hex'),
    'f2c6973a9f494bc3df8add8c74528f024dca9698c1f8cdffddae01b99b5ce1da');
  const cohort = rows.filter(r => r.highest && !r.stage && unmodeledReview[keyOf(r)]);
  const deferred = keys.filter(key => unmodeledReview[key][0] === 'encounter');
  assert.equal(deferred.length, 9);
  for (const subset of [rows.filter(r => r.slot && r.highest && !r.stage), multiple]) {
    assert.deepEqual(subset.filter(r => unmodeledReview[keyOf(r)]).map(keyOf).sort(), keys, 'Missing skill');
    assert.deepEqual(subset.filter(r => r.timeline === 'unmodeled').map(keyOf).sort(), deferred, 'Unexpected unavailable skill');
  }
  for (const row of [...rows, ...multiple]) {
    const key = keyOf(row);
    const review = unmodeledReview[key];
    if (!review) continue;
    const supported = review[0] !== 'encounter';
    assert.equal(ordinaryAttack(row.id, row.slot), supported, key);
    if (supported) assert(['duration', 'deployment'].includes(row.timeline), key + ' needs an attack trace');
    else assert.equal(row.timeline, 'unmodeled', key);
    assert.equal(row.total, null, key + ' returned a skill-only total');
  }
  const byId = new Map(profiles.map(p => [p.id, p]));
  const probes = rows.filter(r => unmodeledReview[keyOf(r)]).map(r => {
    const key = keyOf(r);
    const p = byId.get(r.id)!;
    const modules = [p.module, p.alternateModule, p.thirdModule];
    const mod = r.stage ? modules.findIndex(m => m?.name === r.module) : -1;
    assert(!r.stage || mod >= 0, key);
    const [group] = unmodeledReview[key];
    const build = normalize({ ...createBuild(p, 1), skill: r.slot, rank: r.rank,
      stage: r.stage, alternateModule: mod === 1, thirdModule: mod === 2 });
    assert.equal(build.stage, r.stage, key);
    const basic = normalize({ ...build, skill: 0 });
    const basicLoss: (number | null)[] = [];
    const selectedLoss = defenses.map(([def, res]) => {
      const target = { ...initialTarget, def, res };
      const args = { target, maxHp, duration, activation: 0 };
      const base = simulateEnemyHp({ ...args, build: basic });
      const loss = base ? maxHp - base.points.at(-1)!.hp : null;
      if (key === 'cairn:1') assert.equal(loss, null, 'Review Cairn’s blocked-enemy injury source');
      else assert(loss !== null && Number.isFinite(loss) && loss > 0, key + ' lost its Basic trace');
      basicLoss.push(loss);
      const trace = simulateEnemyHp({ ...args, build });
      if (group === 'encounter') {
        assert.equal(trace, null, key + ' gained a skill model');
        return null;
      }
      assert(trace, key);
      const damage = maxHp - trace.points.at(-1)!.hp;
      assert(Number.isFinite(damage) && damage > 0, key + ' lost ordinary hits');
      if (group === 'pause' || group === 'basic') {
        const window = p.skills[r.slot - 1].ranks[r.rank - 1].duration;
        if (window > 0) {
          const cast = trace.casts[0];
          assert(cast && cast.start === 0 && cast.end === window, key + ' utility duration');
        }
        const ordinary = calculate(basic, target);
        const uptime = duration - (group === 'pause' ? window : 0);
        const hits = Math.floor(uptime / ordinary.attackInterval + 1e-8);
        assert(Math.abs(damage - hits * ordinary.primaryDamage) < 1e-4, key + ' changed the normal attack cadence');
      }
      if (group === 'pause') {
        const cast = trace.casts[0];
        assert(trace.points.every(point => point.time > cast.end || point.hp === maxHp), key + ' dealt damage while paused');
        assert(loss && damage < loss, key + ' pause had no effect');
      }
      return damage;
    });
    return { key, rank: r.rank, module: r.module, stage: r.stage, hpLoss: basicLoss, selectedLoss };
  });
  const entries = cohort.map(r => {
    const key = keyOf(r);
    const p = byId.get(r.id)!;
    const skill = p.skills.find(s => s.slot === r.slot)!;
    const [group, action] = unmodeledReview[key];
    assert.equal(skillScope(r.id, r.slot), 'utility', key);
    assert(skill.useArchiveAction && skill.archive, key);
    assert.equal(skill.archive.actions.length, skill.ranks.length, key);
    assert.equal(skill.archive.descriptions.length, skill.ranks.length, key);
    for (const [i, text] of skill.archive.descriptions.entries()) {
      assert(text.trim() && !skill.archive.actions[i], key);
      if (group === 'pause') assert(skill.ranks[i].duration > 0, key);
    }
    const count = probes.filter(row => row.key === key).length;
    const stages = [p.module, p.alternateModule, p.thirdModule].reduce((n, m) => n + (m?.stages.length ?? 0), 0);
    assert.equal(count, skill.ranks.length * (1 + stages), key);
    const cells = [p.name, 'S' + r.slot + ' · ' + skill.name, key, count, action];
    return { group, name: p.name, slot: r.slot, ranks: skill.ranks.length,
      line: '| ' + cells.map(s => String(s).replaceAll('|', '&#124;').replace(/\s+/g, ' ')).join(' | ') + ' |' };
  }).sort((a, b) => a.name.localeCompare(b.name, 'en') || a.slot - b.slot);
  const operators = new Set(cohort.map(r => r.id)).size;
  const ranks = entries.reduce((n, row) => n + row.ranks, 0);
  const supported = probes.filter(row => row.selectedLoss[0] !== null).length;
  const positive = probes.reduce((n, row) => n + row.hpLoss.filter(loss => loss !== null && loss > 0).length, 0);
  const summary = Object.entries(groups).map(([group, info]) => {
    const subset = entries.filter(row => row.group === group);
    return { title: info.title + ' (' + subset.length + ')', plan: info.plan, lines: subset.map(row => row.line) };
  });
  const number = (value: number) => value.toLocaleString('en-US');
  const markdown = [
    '# Timeline coverage of the 61 utility skills from #447', '',
    'Of the ' + entries.length + ' previously unavailable skills, ' + (keys.length - deferred.length) + ' now have a Timeline and ' +
    deferred.length + ' remain deferred. All are utility in `scripts/audits/dps-skill-scope.ts`. None of their rank descriptions specifies a direct damaging strike. They can change ordinary attacks through pauses, talents or debuffs.', '',
    ...summary.map(section => '- ' + section.title), '',
    '## Evidence and limits', '',
    'The baseline is [#447](https://github.com/arkpedia/arkpedia/pull/447) at `78f4590ed` with arkpedia-data `76fa71e3`. These skills are separate from the 225 that already had damage values in #446. ' +
    operators + ' operators account for ' + ranks + ' skill ranks across ' + number(probes.length) + ' builds including each selectable module stage and no module. The audit also checks each skill at highest rank without a module with five targets requested.', '',
    'Each probe uses maximum promotion and level, potential 1, one boss, ' + duration + ' seconds and DEF/RES of ' + defenses.map(pair => pair.join('/')).join(', ') + '. ' +
    'All ' + number(supported) + ' supported builds produced positive primary HP loss in all three scenarios. The ' +
    number(probes.length - supported) + ' deferred builds returned no skill trace. No skill in this group contributes a separate activation total.', '',
    'Switching only the selection to Basic produced positive HP loss in ' + number(positive) + ' of ' + number(probes.length * defenses.length) +
    ' probes. All ' + (probes.length * defenses.length - positive) + ' exceptions were Cairn S1. Rank changes repeat some Basic builds. Ordinary hits are checked against the attack interval in the uninterrupted group. For pauses the audit checks the window length, zero hits during the skill and lower total damage than Basic.', '',
    'The 12 pauses and 34 uninterrupted skills use Basic for attack damage and interval. These 46 timelines change when attacks land or show that attacks continue. They exclude any talent or conditional module effect missing from Basic, even when the build includes that module. The cadence checks do not validate those effects.', '',
    'The original review compared the prepared descriptions with the pinned EN and CN skill tables (SHA-256 prefixes `e8451b2528a0` and `90c232db674f`). CN covered all 604 ranks. EN covered 564, excluding Jacinta S1, Yukari Takeba S2 and both reviewed Тоска skills. For Тоска, the [second talent](https://prts.wiki/w/冻河) applies 80% ATK as Arts damage each second for six seconds at E2, extended to eight at potential 5. Trigger application and consumption are separate events.', '',
    'Run `node --import tsx scripts/audits/audit-dps-timeline.ts` with the prepared roster. In `.cache/dps-timeline/`, join the ID and slot to `records.jsonl` (rank descriptions, traits, talents and modules), `builds.jsonl`, `multiple.jsonl` and `unmodeled-basic.jsonl` (`hpLoss` for Basic and `selectedLoss` for the skill, in the defense order above). The script checks the cohort and measurements. The scope assessments are manual. To regenerate this file after review, add `--write-unmodeled-review`.', '',
    ...summary.flatMap(section => [
      '## ' + section.title, '', section.plan, '',
      '| Operator | Skill | ID and slot | Builds | Behavior and limits |',
      '| --- | --- | --- | ---: | --- |', ...section.lines, '',
    ]),
  ].join('\n');
  return { markdown, probes, totals: summary.map(section => section.title).join(' · ') };
}
