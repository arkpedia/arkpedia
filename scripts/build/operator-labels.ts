import { isEnglishClientLanguage } from '../../lib/i18n/gameTermCheck';
import type { OperatorLabelPack } from '../../lib/i18n/starterPacks';

// Keep this scope narrow. A term like "block" or "trust" can also mean something
// unrelated in prose, navigation or account instructions.
const operatorLabels = new Set([
  'operators:section.talents', 'operators:section.potential', 'operators:section.mastery',
  'operators:section.masteryPriorities', 'operators:skills.priorityGuide', 'operators:skillRank.mastery',
  'operators:mechanics.talent', 'operators:modules.effect.newTalent', 'operators:talents.promotion',
  'operators:talents.potential', 'operators:talents.fallback', 'operators:promotion.talent',
  'operators:potential.level', 'operators:potential.row', 'operators:roster.statTalent',
  'operators:sort.block', 'operators:sort.community-full', 'operators:stat.block',
  'operators:stat.atk', 'operators:stat.def', 'operators:stat.res', 'operators:stat.trust',
  'operators:statsPanel.trust', 'operators:statsPanel.trustSlider', 'operators:statsPanel.trustHelp',
  'operators:statsPanel.baseTrust', 'operators:files.unlock.trust',
  'operators:preview.masteryUnknown', 'operators:preview.statsLevel', 'operators:preview.statsLevelEstimate',
  'operators:lodestar.inactive', 'operators:lodestar.unlocks',
  'operators:obtain.limited', 'operators:obtain.standard', 'operators:obtain.kernel',
  'ccb:stats.atk', 'ccb:stats.def', 'ccb:stats.res', 'ccb:stats.arts', 'ccb:stats.artsTaken',
  'ccb:stats.block', 'ccb:stats.blockCount', 'ccb:team.potential', 'ccb:team.potentialLabel',
  'ccb:team.trust', 'ccb:team.trustLabel',
]);

/** The same source hashes used by the editor, for matching unreviewed AI rows. */
export function operatorLabelPack(code: string, sources: readonly { key: string; english: string; hash: string }[], values: Record<string, string>,
  revisions: Readonly<Record<string, string[]>> = {}): OperatorLabelPack {
  const labels: OperatorLabelPack = {};
  const global = isEnglishClientLanguage(code);
  for (const { key, english, hash } of sources) {
    const term = operatorLabels.has(key) || /\bmodules?\b/i.test(english) || (code === 'ms' && /\bskills?\b/i.test(english))
      || (code === 'de' && (key === 'operators:group.abilities' || key === 'trends:operators.status.loadingSkillData'));
    // Previously shipped AI values for this key and language only. The legacy
    // terminology refresh still applies to its original Global client scope.
    if (!values[key]) continue;
    const previous = revisions[key];
    if (previous?.length) labels[key] = { sourceHash: hash, value: values[key], previous };
    // Each revised technique has its own source-bound key. A new definition
    // containing “Skill” must never shadow an unknown draft for that key.
    else if (global && term && !key.startsWith('record-techniques:')) labels[key] = { sourceHash: hash, value: values[key] };
  }
  return labels;
}
