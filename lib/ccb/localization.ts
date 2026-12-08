import { activeModifierSummaries, contractSummary, hasUnmodeledEffects, resolvedDescription } from './modifiers';
import type { BattleplanEnemy, BattleplanMap, BattleplanSeason, Contract, ContractGroup, LocalizedNames } from './types';

type OfficialLang = keyof LocalizedNames;

function pickOfficial(names: LocalizedNames | undefined, lang: string): string | null {
  if (!names) return null;
  if (lang === 'ja' || lang === 'ko' || lang === 'zh-CN') {
    const value = names[lang as OfficialLang];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/** Official localized season name (from crisis_v2_table.json), falling back to the English/archive name. */
export function ccbSeasonName(season: Pick<BattleplanSeason, 'name' | 'names'>, lang: string): string {
  return pickOfficial(season.names, lang) ?? season.name;
}

/** Compact season label for the season switcher tiles (strips "Battleplan " in English). */
export function ccbSeasonShortName(season: Pick<BattleplanSeason, 'name' | 'names'>, lang: string): string {
  const official = pickOfficial(season.names, lang);
  if (official) return official;
  return season.name.replace(/^Battleplan /, '');
}

/** Map display name: uses the official CN name when viewing in Simplified Chinese, otherwise the English name. */
export function ccbMapName(map: Pick<BattleplanMap, 'name' | 'originalName'>, lang: string): string {
  if (lang === 'zh-CN' && map.originalName?.trim()) return map.originalName.trim();
  return map.name;
}

/** Official localized area/region name (from handbook_team_table.json / enemy_handbook_table.json). */
export function ccbAreaName(map: Pick<BattleplanMap, 'area' | 'areaNames'>, lang: string): string {
  return pickOfficial(map.areaNames, lang) ?? map.area;
}

/** Contract group display name: uses the official CN slotPackName in zh-CN, or the localized fallback for ungrouped rotating maps. */
export function ccbGroupName(group: Pick<ContractGroup, 'id' | 'name' | 'originalName'>, lang: string, rotationLabel?: string): string {
  if (group.id === '__rotation' && rotationLabel) return rotationLabel;
  if (lang === 'zh-CN' && group.originalName?.trim()) return group.originalName.trim();
  return group.name;
}

/** Official localized enemy name (from enemy_handbook_table.json), falling back to English. */
export function ccbEnemyName(enemy: Pick<BattleplanEnemy, 'name' | 'names'>, lang: string): string {
  return pickOfficial(enemy.names, lang) ?? enemy.name;
}

/** Contract summary in the reader's language: zh-CN uses the official CN game description directly. */
export function ccbContractSummary(contract: Contract, names: Record<string, string>, lang: string): string {
  if (lang === 'zh-CN') return resolvedDescription(contract);
  return contractSummary(contract, names);
}

/** Active modifier list in the reader's language: zh-CN uses official CN descriptions directly without English synthesis. */
export function ccbActiveModifierSummaries(
  contracts: Contract[],
  names: Record<string, string>,
  lang: string,
): { id: string; score: number; text: string; unmodeled: boolean }[] {
  if (lang === 'zh-CN') {
    return contracts.map(contract => ({
      id: contract.id,
      score: contract.score,
      text: resolvedDescription(contract),
      unmodeled: hasUnmodeledEffects(contract),
    }));
  }
  return activeModifierSummaries(contracts, names);
}
