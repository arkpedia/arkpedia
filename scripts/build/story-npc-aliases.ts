import type { StorySpeaker } from '../../lib/story/nativeStory';
import type { StoryIdentity } from './build-story-operators';

// The same printed name changes hands within a chapter. Keep the scene
// intact and avoid linking the impostor to either identity before the reveal.
export const impersonations = [
  { chapter: 'act47side', parts: [0], label: 'Oakley', source: 'act47side_Oakley' }, // part 3, rows 26–38
  { chapter: 'main_3', parts: [13, 14], label: 'Skullshatterer', source: 'npc_Skullshatterer' }, // second wearer
];

export function isImpersonation(chapter: string, part: number, label: string) {
  return impersonations.some(row => row.chapter === chapter && row.label === label && row.parts.includes(part));
}

// EN 40b8daff. These speakers have no shared archive role. Keep their original
// chapter IDs as entry points. The first is the stable People ID. Never group
// by spelling or a shared portrait (the two Theos, for instance, use n240).
const groups: string[][] = [
  // Reunion flashbacks and the names given in main_6/10.
  ['npc_Mephisto', 'npc_Eno'],
  ['main_6_Petrova', 'main_8_Petrova'], // Yeti Squad
  ['main_8_Kashchey', 'main_7_Kashchey'], // Talulah's adoptive father
  // Rhodes Island
  ['main_0_PRTS', 'main_2_PRTS', 'main_7_PRTS', 'act8mini_PRTS'],
  ['act12d0_Dylan', 'act8mini_Dylan', 'story_noirc_set_1_Operator Dylan'], // pilot
  ['story_wyvern_set_1_Operator Chard', 'story_noirc_set_1_Operator Chard', 'main_8_Chard'], // Kal'tsit and his daughter
  ['story_amgoat_set_1_Operator Barty', 'story_amgoat_set_1_Barty', 'story_amgoat_set_2_Operator Barty', 'story_noirc_set_1_Operator Barty'],
  ['story_fang_set_1_Grace', 'act7d5_Instructor Grace', 'act10d5_Instructor Grace',
    'story_beagle_set_1_Instructor Grace', 'story_kroos2_set_1_Instructor Grace', 'story_blitz_set_1_Grace'],
  ['story_kroos_set_1_Lens', 'story_fang_set_1_Lens', 'story_folivo_set_1_Lens'], // Scene's assistant
  ['act13d0_Morte', 'story_bena_set_1_Morte', 'story_vodfox_set_1_Morte', 'story_popka_set_1_Morte'], // Shamare
  ['story_bstalk_set_1_Peacake', 'story_flower_set_1_Peacake'], // Beanstalk
  ['story_bena_set_1_Annie', 'act7mini_Annie'], // Bena
  ['story_shotst_set_1_Gianna', 'story_shotst_set_2_Gianna'], // Meteor
  ['story_shwaz_set_1_Charlie', 'story_shwaz_set_2_Charlie'], // Schwarz's subordinate
  // Victoria and Londinium
  ['main_9_Chef MacMartin', 'main_9_Messenger MacMartin'], // Bagpipe learns his other job in 12:117
  ['main_10_Robben', 'main_12_Robben'], // Horn's resistance
  ['main_12_Rock-18', 'main_14_Rock-18'], // Rockrock's scout drone
  ['main_14_Millscar', 'act37side_Millscar'], // gang leader
  ['act10mini_Bitter Root', 'story_gdglow_set_1_Bitter Root', 'story_quercu_set_1_Bitter Root',
    'story_quercu_set_2_Bitter Root', 'story_kazema_set_1_Bitter Root', 'story_kazema_set_2_Bitter Root'],
  ['act10mini_Bean the Infected', 'story_gdglow_set_1_Bean the Infected'],
  ['act10mini_Stone the Infected', 'story_gdglow_set_1_Stone the Infected'],
  // The Chernobog laboratory, Grand Duchess and Northern Tundra
  ['main_16_Ilia', 'main_17_Ilia'], // Ksenia and Kal'tsit
  ['main_16_Grand Duchess Elisa', 'main_17_Grand Duchess Elisa', 'main_17_Elisaveta'], // main_16/3
  ['main_17_Tulin', 'main_17_Ivan Tulin', 'story_tanya_set_1_Tulin'], // main_17/12
  ['main_10_Koshelna', 'main_16_Koshelna', 'main_17_Koshelna', 'act42side_Koshelna'],
  // Leithanien
  ['act29side_Ewigegnade', 'act42side_Ewigegnade', 'story_baslin_set_1_Ewigegnade'],
  ['act29side_Grimmacht', 'story_baslin_set_1_Grimmacht'],
  ['act18side_Ursula', 'story_pianst_set_2_Ursula'], // Czerny's household
  ['act18side_Andante', 'story_hbisc2_set_1_Andante'], // Vyseheim
  ['act27side_Katia', 'story_agoat2_set_1_Katia'], // Adele's father
  ['act27side_Magna', 'story_agoat2_set_1_Magna'], // Adele's mother
  // Other recurring speakers
  ['act47side_Oakley', 'act47side_Oakley!'], // Mr. Oakley with Mercia in part 3. Oakley? is the impostor.
  ['act38side_Agnese', 'story_whitw2_set_1_Agnese'], // Caesar, Lappland and the Fang
  ['act15mini_Arges', 'act36side_Arges', 'main_14_Arges'], // the Cyclops
  ['act3d0_D.D.D.', 'act12side_D.D.D.'], // festival host
  ['act21mini_Janco', 'story_doberm_set_1_Janco'], // Bolívar
  ['act23side_Jing', 'story_bdhkgt_set_1_Jing'], // Master Jing, distinct from Professor Jing
  ['act19mini_Liang', 'act49side_Liang'], // Garden of Grotesqueries
  ['act31side_Mr. Ruan', 'story_dusk_set_1_Mr. Ruan'], // painter
  ['act5d0_Uncle Tung', 'story_hsguma_set_1_Uncle Tung'], // Lungmen finball stall
  ['act12d0_Yogi', 'act20side_Yogi', 'story_zumama_set_1_Yogi'],
  ['act20side_Yota', 'story_zumama_set_1_Yota'],
];

export function recurringSpeakers(cast: StorySpeaker[]): StoryIdentity[] {
  const members = new Map(cast.map(member => [member.id, member]));
  return groups.flatMap(([id, ...aliases]) => {
    const person = members.get(id);
    const sources = new Set(aliases.filter(alias => members.has(alias)));
    if (!person || !sources.size) return [];
    sources.add(id);
    const name = id === 'main_17_Tulin' ? 'Ivan Tulin' : person.name;
    return [{ id, name, icon: person.icon, sources, aliases: new Set<string>() }];
  });
}
