import { companionCap } from '@/lib/dps/companionPackets';
import { usesHealingDistance } from '@/lib/dps/healing';
import { scenarioOptions } from '@/lib/dps/scenarios';
import { talentOptions } from '@/lib/dps/baseTalents';
import { variableModes } from '@/lib/dps/variableTiming';
import { recoveryOption } from '@/lib/dps/skillRecovery';
import { activationOptions } from '@/lib/dps/timing';
import { archiveModuleEligible, moduleData, moduleCondition, moduleTalentCondition } from '@/lib/dps/modules';
import { damageCondition, damageConditionLabel, damageStackLimit, damageStacks, solobladeHp, usesSolobladeHp } from '@/lib/dps/branchDamage';
import { createBuild, normalize, profile, selectedModule, type Build, type Target } from '@/lib/dps/calculator';
import { say, type ModelText } from '@/lib/dps/strings';
import type { useDpsWords } from './words';
import type { DpsKey } from './strings';

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);
type Field<T> = { [K in keyof Build]-?: NonNullable<Build[K]> extends T ? K : never }[keyof Build];
type Choice = { value: string; label: string };

type Control = { label: string; summary?: string } & (
  | { kind: 'toggle'; field: Field<boolean>; checked: boolean }
  | { kind: 'choice'; field: Field<string | number | boolean>; value: string | number; options: Choice[];
      decode: (value: string) => string | number | boolean | undefined }
  | { kind: 'hp'; field: 'healingAllyMaxHp' | 'enemyCurrentHp' | 'copyAtk' | 'copyFrames'; value?: number; placeholder?: string; min: number; max: number }
);

/** The audit exercises the same controls, eligibility and option decoding as the page. */
export function combatOptions(b: Build, { t, word }: Pick<ReturnType<typeof useDpsWords>, 't' | 'word'>,
  { hideModule, survival, cycle, timeline, target }: { target?: Target; timeline?: boolean; hideModule?: boolean; survival?: boolean; cycle?: boolean } = {}) {
  const p = profile(b);
  const modes = !survival && variableModes(b);
  const activation = !survival && activationOptions(b);
  const condition = !survival && damageCondition(b);
  const talent = !survival && archiveModuleEligible(b) ? talentOptions(b, moduleData(b)) : undefined;
  const stacks = talent?.stacks;
  const talentToggle = !hideModule && !survival && moduleTalentCondition(b);
  const moduleToggle = !hideModule && !survival && moduleCondition(b);
  const spToggle = !survival && recoveryOption(b);
  const stackLimit = survival ? 0 : damageStackLimit(b);
  const controls: Control[] = [];
  function toggle(field: Field<boolean>, name: DpsKey | ModelText, initial = false) {
    const label = typeof name === 'string' ? t(name) : word(name);
    const checked = b[field] ?? initial;
    controls.push({
      field, summary: checked ? label : initial ? t('editor.off', { label }) : undefined,
      kind: 'toggle', label, checked,
    });
  }
  function pick(field: Field<string | number | boolean>, label: string, value: string | number, options: Choice[],
    decode: (value: string) => string | number | boolean | undefined = Number, showLabel = false, short?: string) {
    const selected = options.find(o => o.value === String(value))?.label;
    const summary = short ?? (field === 'reedContacts' ? t('editor.fireballs', { count: Number(value) })
      : field === 'talentStacks' && p.id === 'excu2' ? t('editor.laterano', { count: Number(value) })
      : field === 'reedCinder' ? t(value === 0 ? 'editor.cinder.mean' : value === 1 ? 'editor.cinder.full' : 'editor.cinder.absent')
      : showLabel && selected ? t('editor.setting', { label, value: selected }) : selected);
    controls.push({
      field, summary,
      kind: 'choice', label, value, options, decode,
    });
  }
  function count(field: Field<number>, label: string, n: number, min: number, max: number,
    format: (n: number) => string = String) {
    pick(field, label, n, range(min, max).map(v => ({ value: String(v), label: format(v) })), Number, true);
  }
  function measure(field: Field<number>, key: DpsKey, min: number, max: number, step: number, preset: number) {
    const options = range(0, Math.round((max - min) / step)).map(i => {
      const value = String(Number((min + i * step).toFixed(2)));
      return { value, label: value };
    });
    if (field === 'weight' || field === 'moveSpeed') {
      options.unshift({ value: 'auto', label: t('editor.autoValue', { value: preset }) });
      pick(field, t(key), b[field] ?? 'auto', options, v => v === 'auto' ? undefined : Number(v), true);
    } else pick(field, t(key), b[field] ?? preset, options, Number, true);
  }
  const percent = (n: number) => n + '%';
  const choices = (names: string[]) => names.map((label, i) => ({ value: String(i), label }));
  if (!survival) {
    for (const { field, label, value, options } of scenarioOptions(b)) {
      if (options.length < 2) continue;
      const selected = options[value];
      const numeric = 'key' in selected && selected.key === 'scenario.count';
      const count = numeric ? Number(selected.params?.count) : 0;
      const short = numeric && 'key' in label ? (
        label.key === 'scenario.summons' ? t('editor.summons', { count })
        : label.key === 'scenario.drones' ? t('editor.drones', { count })
        : label.key === 'scenario.crabs' ? t('editor.crabs', { count })
        : label.key === 'scenario.enemies' ? t('editor.blocked', { count })
        : label.key === 'scenario.wolves' ? t('editor.wolves', { count }) : undefined) : undefined;
      pick(field, word(label), value, choices(options.map(option => word(option))), Number, numeric, short);
    }
    const key = p.id + ':' + b.skill;
    if (key === 'blitz:1' && b.elite) toggle('stunImmune', say('packet.immune'), target?.stunImmune ?? false);
    if (key === 'aurora:1') toggle('noBlock', say('module.unblocked'));
    if (key === 'sophia:1') toggle('extraBlock', say('utility.extraBlock'));
    if (key === 'brownb:1' && moduleData(b)?.code === 'FGT-Y') toggle('moduleActive', say('module.healthy'));
    if (key === 'nightm:2') measure('moveSpeed', 'editor.speed', 0, 3, .1, target?.moveSpeed ?? 1);
    if (key === 'sntlla:2') {
      measure('tileDistance', 'editor.distance', 0, 3, 1, 1);
      toggle('sideTile', 'editor.left');
      toggle('freezeImmune', 'editor.freezeImmune', target?.frozenImmune ?? false);
    }
    if (key === 'yato2:3' || key === 'orchd2:3') {
      const arrow = key === 'orchd2:3';
      measure('tileDistance', 'editor.distance', arrow ? .25 : 0, arrow ? 10 : 5, .25, 1);
      if ((b.targetCount ?? 1) > 1) measure('targetSpacing', 'editor.spacing', 0, 3, .5, 1);
      if (arrow) measure('weight', 'editor.weight', -2, 5, 1, target?.massLevel ?? 3);
    }
    if (key === 'catap2:1') count('mercenaryCharges', word(say('scenario.charges')), b.mercenaryCharges ?? 1, 1, 5);
    if (key === 'clemnt:3') {
      count('externalBurst', t('editor.external'), b.externalBurst ?? 0, 0, 15,
        n => n ? t('unit.seconds', { value: n }) : '0');
      if (b.externalBurst) pick('burstLocation', t('editor.burstTile'), b.burstLocation ?? 0,
        choices([t('editor.same'), t('editor.adjacent'), t('editor.distant')]));
    }
    if (modes && !(timeline && key === 'catap2:1')) pick('variableMode', word(say('timing.scenario')), b.variableMode ?? 0,
      choices(modes.map(name => word(say(`timing.${name}`)))));
    if (activation) pick('activationIndex', t('editor.activation'), b.activationIndex ?? 0,
      choices(activation.map(name => t(`editor.activation.${name}`))));
    if (p.id === 'siege2' && b.elite > 0) count('nearbyAllies', word(say('talent.nearbyAllies')), b.nearbyAllies ?? 0, 0, 8);
    if (spToggle) toggle('spCondition', spToggle);
    if (moduleToggle) toggle('moduleActive', moduleToggle);
    if (talent && p.id === 'fmout') pick('moduleRoll', word(say('module.roll')), b.moduleRoll ?? 'hp',
      (['hp', 'atk', 'speed'] as const).map(value => ({ value, label: word(say(`module.${value}Roll`)) })), String);
    if (stacks && p.id === 'halo2' && b.skill === 2)
      pick('talentStacks', word(say('talent.slows')), stacks.count === stacks.max ? stacks.max : 0,
        [{ value: '0', label: word(say('talent.partialSlows')) }, { value: String(stacks.max), label: word(say('talent.slowCap')) }]);
    else if (stacks && p.id === 'lmlee') pick('talentStacks', word(stacks.label), stacks.count, choices([
      word(say('talent.leeNone')), word(say('talent.leeBlocked')), word(say('talent.leeOnly')),
    ]));
    else if (stacks) count('talentStacks', word(stacks.label), stacks.count, stacks.min, stacks.max,
      value => stacks.seconds ? word(say('talent.elapsedChoice', { n: value * stacks.seconds })) : String(value));
    if (talent?.hp) count('talentHp', word(talent.hp.label), talent.hp.value, 1, 100, percent);
    if (talent?.other) toggle('talentSecondary', talent.other);
    if (talentToggle) toggle('moduleTalentActive', talentToggle);
    if (condition === 'fragile') pick('damageCondition', t('editor.fragile'), b.damageCondition == null ? 0 : b.damageCondition ? 1 : 2,
      choices([t('editor.cinder.average'), t('editor.cinder.all'), t('editor.cinder.none')]),
      v => v === '0' ? undefined : v === '1', true);
    else if (condition) toggle('damageCondition', damageConditionLabel(b, condition));
    if (p.id === 'pallas' && b.elite > 0 && b.skill > 0) {
      toggle('belowVigor', say('condition.belowVigor'));
      if (b.skill === 3) toggle('meleeAhead', say('condition.meleeAhead'));
    }
    if (timeline && p.subclass === 'Soloblade') count('initialHp', t('editor.startingHp'), b.initialHp ?? 100, 1, 100, percent);
    else if (usesSolobladeHp(b)) count('strikeHp', t('editor.strikeHp'), solobladeHp(b), 1, 100, percent);
    if (stackLimit > 0) count('dotStacks', t('editor.dotStacks'), damageStacks(b), 0, stackLimit);
    if (p.id === 'gnosis' && b.skill > 0 && b.elite > 0) pick('gnosisStatus', t('editor.gnosisStatus'), b.gnosisStatus ?? 'auto',
      (['auto', 'immune', 'cold', 'frozen'] as const).map(value => ({ label: t(`editor.gnosis.${value}`), value })), String);
    if (p.id === 'lumen' && b.skill === 3) pick('healingTargetHasStatus', t('editor.allyStatus'), b.healingTargetHasStatus ? 1 : 0,
      choices([t('editor.allyStatus.clear'), t('editor.allyStatus.cleanse')]), v => v === '1');
    const companions = companionCap(b);
    if (companions) {
      if (p.id === 'tecno') count('companions', word(say('companion.puppets')), b.companions ?? 0, 0, companions);
      else if (companions === 2)
        pick('companions', word(say('companion.ownerMode')), b.companions ?? 0, choices([
          word(say('companion.ownerOff')), word(say('companion.ownerNormal')), word(say('companion.ownerBlock')),
        ]));
      else {
        const name = say(p.id === 'dusk' ? 'companion.freeling' : p.id === 'kazema' ? 'companion.doll'
          : p.id === 'mcnist' ? 'companion.device' : 'companion.owner');
        const label = word(say('companion.include', { name }));
        pick('companions', label, b.companions ?? 0, choices([word(say('module.off')), word(say('module.on'))]), Number, true);
      }
    }
    if (p.id === 'necras' && b.skill === 3) count('servantUpgrades', word(say('companion.upgrades')), b.servantUpgrades ?? 0, 0, 6);
    if (p.id === 'mlyss' && b.skill >= 2) {
      pick('copyForm', word(say('companion.forms')), b.copyForm ?? 0, choices([
        word(say('companion.noCopy')), word(say('companion.meleePhysical')), word(say('companion.meleeArts')),
        word(say('companion.rangedPhysical')), word(say('companion.rangedArts')),
      ]));
      if (b.copyForm) {
        for (const field of ['copyAtk', 'copyFrames'] as const) {
          const label = word(say(field === 'copyAtk' ? 'companion.attack' : 'companion.frames'));
          const fallback = field === 'copyAtk' ? 500 : 30;
          controls.push({ field, kind: 'hp', label, value: b[field], min: 1, max: field === 'copyAtk' ? 9999 : 600,
            placeholder: String(fallback), summary: t('editor.setting', { label, value: b[field] || fallback }) });
        }
        if (b.copyForm > 2) {
          count('copyCount', word(say('companion.copies')), b.copyCount ?? 1, 1, 5);
          if (b.skill === 2 && (b.copyCount ?? 1) < 5 && (b.copyFrames ?? 30) * 5 < 450)
            toggle('copySplits', say('companion.splits'));
        } else count('copyTheft', word(say('companion.theft')), b.copyTheft ?? 0, 0, 25, n => String(10 * n));
      }
    }
    if (p.id === 'nasti' && b.skill === 3) count('platformLevel', word(say('recovery.platform')), b.platformLevel ?? 1, 1, 3);
    if (p.id === 'shu' && b.skill > 0 && b.elite === 2) {
      pick('shuSquad', word(say('recovery.squad')), b.shuSquad ?? 0, choices([
        word(say('recovery.squadOff')), word(say('recovery.squadClass')), word(say('recovery.squadSui')), word(say('recovery.squadBoth')),
      ]));
      if (b.skill === 3) toggle('shuEnemy', say('recovery.enemy'));
    }
    if (p.id === 'silent' && b.skill === 2) toggle('includeCaster', say('recovery.droneCaster'));
    if (p.id === 'reed2' && b.skill === 2) {
      toggle('includeCaster', say('recovery.reedCaster'));
      const max = b.rank >= 7 ? 6 : 3;
      count('reedContacts', t('editor.reedContacts'), Math.min(b.reedContacts ?? 3, max), 1, max);
    }
    if (p.id === 'titi' && (b.skill === 1 || b.skill === 3) && b.elite > 0)
      pick('titiTarget', t('editor.titiTarget'), b.titiTarget ?? 'moving',
        (['moving', 'stationary', 'asleep'] as const).map(value => ({ value, label: t(`editor.titiTarget.${value}`) })), String);
    if (p.id === 'demkni' && b.skill > 0 && b.elite > 0) count('healingAtkStacks', t('editor.sariaStacks'), b.healingAtkStacks ?? 0, 0, 5);
    if ((p.id === 'yu' && b.skill === 3) || ((p.id === 'bldsk' || p.id === 'amiya3') && b.skill > 0) || ((p.id === 'flwr2' || p.id === 'mlyss' && (b.copyForm ?? 0) < 3) && b.skill === 2)) {
      const label = t('editor.allyHp');
      controls.push({ field: 'healingAllyMaxHp', summary: t('editor.setting', { label, value: b.healingAllyMaxHp ?? 3000 }),
        kind: 'hp', label, value: b.healingAllyMaxHp, min: 1, max: 99999 });
    }
    if (p.id === 'logos' && b.skill === 1 || p.id === 'makoto' && b.skill === 2 || p.id === 'etlchi' && b.skill === 3) {
      const label = word(say(p.id === 'etlchi' ? 'contact.linkHp' : 'contact.hp'));
      controls.push({ kind: 'hp', field: 'enemyCurrentHp', label, value: b.enemyCurrentHp, placeholder: '—', min: 1, max: 9999999,
        summary: b.enemyCurrentHp ? t('editor.setting', { label, value: b.enemyCurrentHp }) : undefined });
    }
    if (usesHealingDistance(b))
      pick('distantHealingTarget', t('editor.allyDistance'), b.distantHealingTarget ? 1 : 0,
        choices([t('editor.allyDistance.near'), t('editor.allyDistance.far')]), v => v === '1');
    if (p.id === 'rosmon' && b.elite === 2) toggle('casterDeployed', say('condition.caster'), true);
    if (p.id === 'harold' && b.skill === 2) toggle('highInjury', 'editor.highInjury');
    if (p.id === 'reed2' && b.elite > 0 && (b.skill === 1 || b.skill === 2))
      pick('reedCinder', t('editor.reedCinder'), b.reedCinder == null ? 0 : b.reedCinder ? 1 : 2,
        choices([t('editor.cinder.average'), t('editor.cinder.all'), t('editor.cinder.none')]),
        v => v === '0' ? undefined : v === '1', true);
    if (p.id === 'titi' && b.elite === 2 && b.skill !== 2) toggle('titiVigor', 'editor.titiVigor', true);
    if (p.id === 'ccheal' && b.skill) toggle('healingTargetBelowHalf', 'editor.allyBelowHalf');
    if (p.id === 'susuro') {
      if (b.elite > 0) toggle('lowCostHealingTarget', 'editor.cheapAlly');
      if (b.stage > 0) toggle('healingTargetBelowHalf', 'editor.allyBelowHalf');
    }
  }
  if (p.id === 'haruka' && b.skill === 2 && !cycle)
    pick('firstHealingCast', t('editor.activation'), b.firstHealingCast ? 0 : 1,
      choices([t('editor.activation.first'), t('editor.activation.later')]), v => v === '0');
  if (p.id === 'skadi2') {
    toggle('abyssalAlly', 'editor.abyssalAlly');
    if (b.stage > 0 && !b.alternateModule) toggle('twoAlliesInRange', 'editor.twoAllies');
  }
  if (p.id === 'qiubai' && b.skill !== 1) {
    pick('control', t('editor.control'), b.control,
      (['none', 'one', 'both'] as const).map(value => ({ label: t(`editor.control.${value}`), value })), String);
    if (b.skill === 3) toggle('stacked', 'editor.maxAspd', true);
  }
  if (p.id === 'phatm2' && b.skill === 2) toggle('plotSummon', 'editor.plotSummon');
  if (p.id === 'angel' && b.stage > 0) {
    toggle('traitActive', b.alternateModule ? 'editor.groundEnemy' : 'editor.aerialTarget');
    if (b.alternateModule && b.stage >= 2) count('penetrationStacks', t('editor.defIgnoreStacks'),
      b.penetrationStacks ?? 0, 0, selectedModule(b)!.stages[b.stage - 1].talents[0][0].values.max_stack_cnt);
  }
  if (!hideModule && p.id === 'agoat2' && b.stage > 0 && b.alternateModule) toggle('traitActive', 'editor.injuredAlly');
  if (p.id === 'skadi' && b.stage > 0) toggle('traitActive', b.alternateModule ? 'editor.blockedTarget' : 'editor.afterRevival');
  if (p.id === 'phatom' && b.stage > 0 && b.alternateModule) toggle('traitActive', 'editor.phantomAlone');
  if (p.id === 'hsgma2') {
    toggle('tenacity', 'editor.maxTenacity');
    if (b.skill === 3) toggle('lastStand', 'editor.lastStand');
  }
  if (p.id === 'rfrost' && b.skill === 2) toggle('trapInRange', 'editor.trapInRange');
  if (['robin', 'doroth', 'rfrost', 'wulfen'].includes(p.id) && b.stage > 0) toggle('lastStand', 'editor.enhancedTrap');

  return controls;
}

/** Keep only the loadout and inputs edited outside Combat conditions.
 * Hidden dependent values (e.g. Vigil's TAC-Y bonus) must also reset. */
export function resetCombatOptions(b: Build): Build {
  const { character, id, elite, level, trust, potential, skill, rank, stage, alternateModule, thirdModule,
    targetCount, customDamage, allyDef } = b;
  return normalize({ ...createBuild(character, id), elite, level, trust, potential, skill, rank, stage,
    alternateModule, thirdModule, targetCount, customDamage, allyDef });
}
