import accountMap from '../../data/game-account-map.json';
import type { Operator, OperatorModule } from './operatorTypes';
import { STAT_KEYS } from './operatorStats';
import { rosterCombatBonuses } from './rosterCombatStats';
import { rosterModuleType } from './rosterFilters';
import { rosterBio, rosterStats, type RosterMetadata } from './rosterSort';

// Keep the account map server-side. Its module keys come from Global charEquip,
// even when the operator record already includes upgrades released only in CN.
const globalChars: Record<string, { modules: Record<string, number> }> = accountMap.chars;

function moduleSummary(upgrades: OperatorModule[]) {
  return {
    hasUpgradeModule: upgrades.length > 0,
    moduleTypes: upgrades.map(module => rosterModuleType(module.name ?? module.badgeText ?? '')).filter(type => type !== undefined),
  };
}

export function rosterMetadata(operator: Pick<Operator, 'basicInfo' | 'stats' | 'modules' | 'internalName' | 'skills' | 'talents'>): RosterMetadata {
  const stats = rosterStats(operator.stats);
  const upgrades = operator.modules?.filter(module => module.type === 'Upgrade') ?? [];
  const released = operator.internalName && globalChars[operator.internalName]?.modules;
  return {
    bio: rosterBio(operator.basicInfo),
    stats,
    combatBonuses: rosterCombatBonuses(operator, stats?.[STAT_KEYS.indexOf('redeploy')] ?? undefined),
    ...moduleSummary(upgrades),
    globalModules: moduleSummary(upgrades.filter(module => released && module.moduleId && Object.hasOwn(released, module.moduleId))),
  };
}
