import { defineText } from '@/lib/i18n/siteText';

/**
 * /techniques and /synergies: the pages, their filters and the two record dialogs. A
 * technique's name, umbrella and definition, a faction's or class's name and an operator's
 * own skill text are record text and stay as the data has them.
 */
export const TECHNIQUES_TEXT = defineText('techniques', 'Techniques and synergies', {
  // What a technique does (lib/techniques/techniqueKinds.ts keeps the English as its key).
  'kind.crowdControl': 'Crowd control',
  'kind.debuffs': 'Debuffs',
  'kind.damage': 'Damage',
  'kind.defense': 'Defense',
  'kind.sp': 'SP & skills',
  'kind.utility': 'Utility',
  'kind.other': 'Other',

  // Where an operator has it.
  'source.any': 'Any source',
  'source.skill': 'From a skill',
  'source.talent': 'From a talent',
  'source.trait': 'From the trait or branch',
  'source.module': 'From a module',
  'source.skillShort': 'skill',
  'source.talentShort': 'talent',
  'source.traitShort': 'trait or branch',
  'source.moduleShort': 'module',
  'source.skillNamed': 'S{number} · {name}',
  'source.talentNumbered': 'Talent {number}',
  'source.traitName': 'Trait',
  'source.traitChip': 'TR',

  // /techniques.
  'page.title': 'Techniques',
  'page.description': 'Arknights techniques: the mechanics behind skills and talents, with the operators that use each one.',
  'page.heading': 'Techniques',
  'page.sub': "{techniques} techniques across {operators} operators' skills, talents, traits and modules. Pick one to see who has it, and where.",
  'page.search': 'Search techniques or operators',
  'page.searchPlaceholder': 'Technique or operator…',
  'page.kind': 'Kind',
  'page.rarity': 'Rarity',
  'page.rarityStar': '{rarity}-star',
  'page.class': 'Class',
  'page.where': 'Where the operator has it',
  'page.sortBy': 'Sort by',
  'page.sortKind': 'Kind',
  'page.sortCount': 'Most operators',
  'page.sortName': 'A–Z',
  'page.reset': 'Reset',
  'page.none': 'No technique matches',
  'page.noneHint': 'Try another search, or reset the filters.',
  'page.all': 'All {count} techniques',
  'page.some': '{shown} of {count} techniques',
  'page.operatorFilters': ' · operators: {filters}',
  'page.operatorsHidden': ' operators',
  'page.quoted': '“{query}”',

  // A technique's record.
  'record.count': '{count} {count, plural, one {operator} other {operators}}',
  'record.countOf': '{count} {count, plural, one {operator} other {operators}} of {total}',
  'record.only': 'Only {filters}',
  'record.byBranch': 'By branch',
  'record.everyBranch': 'Every {branch}',
  'record.m3': 'M3 pick',

  // What a synergy grants (lib/techniques/synergyBuffs.ts keeps the English as its key).
  'buff.atk': 'ATK',
  'buff.aspd': 'ASPD',
  'buff.def': 'DEF',
  'buff.maxHp': 'Max HP',
  'buff.hpRecovery': 'HP recovery',
  'buff.protection': 'Protection',
  'buff.sp': 'SP',
  'buff.dp': 'DP & redeploy',
  'buff.ammo': 'Ammo',
  'buff.damage': 'Damage',
  'buff.other': 'Other',

  // /synergies.
  'synergies.title': 'Synergies',
  'synergies.description': 'Arknights operator synergies: which skills, talents and modules work together, grouped by effect.',
  'synergies.heading': 'Synergies',
  'synergies.sub': "{factions} factions and {classes} classes that an operator's skill, talent or module buffs. Pick one to see who grants what, and who it reaches.",
  'synergies.search': 'Search synergies or operators',
  'synergies.searchPlaceholder': 'Faction, class or operator…',
  'synergies.show': 'Show',
  'synergies.all': 'All',
  'synergies.factions': 'Factions',
  'synergies.classes': 'Classes',
  'synergies.reset': 'Reset',
  'synergies.buff': 'Buff',
  'synergies.none': 'No synergy matches',
  'synergies.noneHint': 'Try another search, or reset the filters.',
  'synergies.allCount': 'All {count} synergies',
  'synergies.some': '{shown} of {count} synergies',
  'synergies.granting': ' · granting {buff}',
  'synergies.class': 'Class',
  'synergies.faction': 'Faction',
  'synergies.grantedBy': 'Granted by {names}',
  'synergies.reachClass': 'Reaches {count} more {name}{count, plural, one {} other {s}}',
  'synergies.reachFaction': 'Reaches {count} more {count, plural, one {member} other {members}}',
  'synergies.everyMember': 'Every member grants one',

  // A synergy's record.
  'synergy.label': '{name} synergies',
  'synergy.giversClass': '{count} {count, plural, one {operator buffs} other {operators buff}} {name}s',
  'synergy.giversFaction': '{count} {count, plural, one {operator buffs} other {operators buff}} {name}',
  'synergy.reach': '; the buffs reach {count} more {name} {count, plural, one {operator} other {operators}}.',
  'synergy.end': '.',
  'synergy.grantedBy': 'Granted by',
  'synergy.alsoClass': 'Also every other {name}',
  'synergy.alsoFaction': 'Also in {name}',
});
