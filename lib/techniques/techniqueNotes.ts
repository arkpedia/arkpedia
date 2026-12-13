import type { TECHNIQUES_TEXT } from '@/components/techniques/strings';

type Note = Extract<keyof typeof TECHNIQUES_TEXT.messages, `note.${string}`>;

// An operator record can carry an older editorial tip. Pair both its mechanic and
// exact source, never a game quotation or a newly changed description. Equivalent
// tips share one editable site message across the record and Techniques.
const notes: [string, string, Note][] = [
  ["Global Range", "Heals allies no matter where they are", 'note.globalHealing'],
  ["Global Range", "Attack non-camouflauged enemies no matter where they are", 'note.globalAttack'],
  ["Damage Over Time", "Enemies incur a damage per second for a certain duration", 'note.continuousDamage'],
  ["Damage Over Time", "This skill has the widest range to cause bleed onto hit-count required enemies.", 'note.wideHits'],
  ["Damage Over Time", "Slight burn that provides damage over time", 'note.burning'],
  ["Damage Over Time", "Favored against hit-count based enemies", 'note.hitCount'],
  ["Camouflage", "Has a time period of not receiving any attacks except AOE and environmental damage", 'note.camouflageSelf'],
  ["Camouflage", "Gives a unit a time period of not receiving any attacks except AOE and environmental damage", 'note.camouflageAlly'],
  ["Camouflage", "Gives multiple units a time period of not receiving any attacks except AOE and environmental damage", 'note.camouflageGroup'],
  ["Hit Rate Down", "Ground enemies in her smoke have reduced Physical and Arts hit rate while her skill is active.", 'note.smoke'],
  ["Hit Rate Down", "Graceful Shadow lowers the Physical and Arts hit rate of enemies in the eight tiles around Narantuya by 20%.", 'note.nearbyAccuracy'],
  ["Hit Rate Down", "Descent lowers the Physical and Arts hit rate of ground enemies in her attack range.", 'note.rangeAccuracy'],
  ["Repositioning", "Allows the unit to enter a different tile", 'note.move'],
  ["Repositioning", "Allows the same chosen unit to enter a different tile", 'note.deliveryMove'],
  ["Revival", "Allows a chosen unit to redeploy into the stage after being defeated, giving a 'second life' in the stage", 'note.deliveryRevive'],
  ["Revival", "Allows this unit to not retreat and have a 'second life' in the stage", 'note.revive'],
  ["Revival", "With sufficient DP, this unit could technically not retreat and have 'unlimited' lives.", 'note.costRevive'],
  ["Reflection Damage", "Able to reflect damage onto enemies (especially ranged)", 'note.reflectDamage'],
  ["Reflection Damage", "Able to reflect statuses onto enemies (especially ranged)", 'note.reflectStun'],
  ["Scaler", "The damage output of this unit scales with enemies' DEF", 'note.enemyDefense'],
  ["Scaler", "Dragon's damage increases based on enemies' HP, perfect for elites and bosses.", 'note.waveHp'],
  ["Scaler", "The damage output of this unit scales with enemies' HP", 'note.summonHp'],
  ["Invulnerable", "Has a time period of not receiving any attacks from enemies", 'note.invulnerable'],
  ["Invulnerable", "Allows Titi and the chosen unit to not take any damage.", 'note.sleep'],
  ["Focused AOE", "If the dragon is used in a smaller area, it can cause repeated damage.", 'note.waveHits'],
  ["Focused AOE", "Focus a damage in a small area to wipe smaller enemies and damage bigger ones.", 'note.focus'],
  ["Focused AOE", "Placing two dragons nearby can increase damage output on enemies in the middle of the two", 'note.dragons'],
  ["Focused AOE", "Placing the two units receiving the fireballs nearby can increase damage output on enemies in the middle of the two.", 'note.fireballs'],
  ["Focused AOE", "Give the 'Eye of the Blizzard' to a nearby unit to increase the damage received by enemies in between Silverash and the chosen unit", 'note.storm'],
  ["Focused AOE", "Use Leizi's skill to nearer walls to cause more ripples and increase the damage received", 'note.currents'],
  ["Focused AOE", "Place the seaborn near to Skadi so as to increase the true damage received by enemies in between the two", 'note.trueDamage'],
  ["Focused AOE", "Place units as widely apart as possible so as to get the biggest range of debuff and AOE damage", 'note.spread'],
  ["Invisibility", "Has a time period of not receiving any attacks except environmental damage", 'note.invisible'],
  ["Invisibility", "Drones have a time period of not receiving any attacks except environmental damage", 'note.invisibleDrones'],
  ["AOE Nuke", "Group enemies closely together and disable skill to pour big damage", 'note.endSkill'],
  ["AOE Nuke", "Group enemies closely together to deal maximum big damage", 'note.group'],
  ["AOE Nuke", "Group enemies closely together to deal maximum big damage at first hit", 'note.firstHit'],
  ["AOE Nuke", "Group enemies closely together to deal maximum big damage in a singular instance", 'note.singleHit'],
  ["AOE Nuke", "Group enemies closely together to deal maximum big explosion damage", 'note.explosion'],
  ["Immortality", "Allow multiple units to take big damage from enemies, while also not dying for it.", 'note.fatalDamage'],
  ["Immortality", "Allow units to take big damage from enemies, while also not dying for it.", 'note.fatalDamage'],
  ["Immortality", "Allow this unit to take big damage from enemies while not dying for it.", 'note.survive'],
  ["Immortality", "Allow this unit to take big damage from enemies, while also not dying for it.", 'note.survive'],
  ["Immortality", "Allow the Ave Mujica crew to take big damage from enemies, while not dying for it.", 'note.fever'],
  ["Immortality", "Allow a unit to take big damage from enemies, while also not dying for it.", 'note.save'],
  ["Fear", "Causes enemies to move away from the unit casting fear", 'note.fear'],
  ["Hit Reduction", "Lowers ranged enemies' projectile speed, often cutting them away so as to not receive damage", 'note.projectiles'],
  ["Hit Reduction", "Chance to remove projectiles, ideally hard-hitting ones keeping your squad alive for longer", 'note.fireWall'],
  ["Bait", "Bait enemies with the cages", 'note.cage'],
  ["Bait", "Bait enemies with three crystals before they can hit W'isadel", 'note.shadows'],
  ["Bait", "Bait enemies with taunting cages", 'note.decoy'],
];
const index = new Map(notes.map(([name, text, key]) => [name + '\n' + text, key]));

export function techniqueNote(name: string | null | undefined, text: string | null | undefined) {
  return name && text ? index.get(name + '\n' + text) : undefined;
}

// A recommendation shared by more than one member keeps one review entry.
// A similarly worded game effect is never a recommendation.
const recommendations: [string, string, string, Note][] = [
  ["char_2027_wang", "faction", "Powerful Sui team led by Shu", 'note.shu'],
  ["char_172_svrash", "branch", "Lowers their redeployment time", 'note.executors'],
  ["char_172_svrash", "faction", "Kjerag-based Team led by Silverash the Reignfrost", 'note.reignfrost'],
  ["char_1046_sbell2", "faction", "Kjerag-based Team led by Silverash the Reignfrost", 'note.reignfrost'],
  ["char_400_weedy", "unit", "Gives assistance to Weedy by lowering enemies' weights", 'note.weedy'],
  ["char_4141_marcil", "faction", "The main cast of the anime can come together to benefit each other", 'note.party'],
];
export function synergyNote(id: string | null | undefined, type: string, text: string | null | undefined) {
  return recommendations.find(([owner, group, old]) => owner === id && group === type && old === text)?.[3];
}
