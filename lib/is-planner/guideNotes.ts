// Curated offline player advice. Tiers are our summary of the authors’
// priorities. Scope is evaluated before ranking or counting regions.
export const guides = {
  reshape: { region: 'JP', title: 'GameLudens · Reshape devices and boss picks', url: 'https://gameludens.com/arknights/11554/' },
  cage: { region: 'JP', title: 'GameLudens · Cage Control Device encounters', url: 'https://gameludens.com/arknights/11381/' },
  low: { region: 'CN', title: 'TapTap · Budget operators across IS seasons', url: 'https://www.taptap.cn/moment/841829943309500683' },
  ratings: { region: 'CN', title: '233 · Collectible reviews in the comments', url: 'https://www.233leyuan.com/post-detail/2080329677325336576' },
  cn5: { region: 'CN', title: 'TapTap · Tactical Assault runs', url: 'https://www.taptap.cn/moment/838874289343041478' },
  cn8: { region: 'CN', title: '233 · Low-rarity recruitment discussion', url: 'https://www.233leyuan.com/post-detail/2102095580744888320' },
  cnrs10: { region: 'CN', title: '233 · Pre-DLC squad rankings', url: 'https://www.233leyuan.com/post-detail/2095144606919159808' },
  cnrs6: { region: 'CN', title: '233 · Mid-run draft choices', url: 'https://www.233leyuan.com/post-detail/2082534225735950336' },
  wiki: { region: 'JP', title: 'Arknights Wiki · Floor plans, trading and D15 bosses', url: 'https://arknights.wikiru.jp/?%E7%B5%B1%E5%90%88%E6%88%A6%E7%95%A5%E3%80%8C%E5%A0%95%E8%90%BD%E8%80%85%E3%81%AE%E9%BB%92%E6%B5%81%E6%A8%B9%E6%B5%B7%E3%80%8D' },
  jp7: { region: 'JP', title: 'GameLudens · First clears and ending routes', url: 'https://gameludens.com/arknights/11128/' },
  kw: { region: 'KR', title: 'DCInside · Pre-DLC routes and Parts', url: 'https://gall.dcinside.com/mgallery/board/view/?id=mibj&no=6215321&page=1&search_head=190' },
  en11: { region: 'Global', title: 'Day 1 · Road to D15', url: 'https://www.reddit.com/r/arknights/comments/1yrv6dj/the_black_flow_of_the_drowning_seekers_is7_day_1/' },
  en15a: { region: 'Global', title: 'Reconcile · Team building and survival', url: 'https://www.reddit.com/r/arknights/comments/1yv6qa9/general_strategy_of_ending_3_in_is7/' },
  cn: { region: 'CN', title: '不氪叔叔我们不氪 · Clear notes and first picks', url: 'https://www.sina.cn/news/detail/5336321010960577.html' },
  tap: { region: 'CN', title: 'Coconut · D0–15 runs and ending counters', url: 'https://www.taptap.cn/moment/829751040990512422' },
  ranged: { region: 'CN', title: '233 · D15 Tactical Ranged, endings 1 and 2', url: 'https://www.233leyuan.com/post-detail/2079287825507807232' },
  shop: { region: 'CN', title: '愿风裁尘 · Supertrader collection runs', url: 'https://www.233leyuan.com/post-detail/2099536254468382720' },
  jp: { region: 'JP', title: 'Arknights 攻略Lab · IS7 recruitment and squads', url: 'https://game.technophere.com/arknights/black-lake-operators/' },
  kr: { region: 'KR', title: 'DCInside · IS7 Medic training', url: 'https://gall.dcinside.com/mgallery/board/view/?id=mibj&no=6214939&page=1' },
  en: { region: 'Global', title: 'AltruisticDealer4717 · pre-DLC IS7 tips', url: 'https://www.reddit.com/r/arknights/comments/1ysio9a/some_useful_psa_i_think_are_worthwhile_to_share/' },
  central: { region: 'Global', title: 'IS Central · Draft chart, progression and ending 1', url: 'https://is-central.github.io/is7-black-flow/is7-progression/' },
  general: { region: 'CN', title: '佛系摸鱼 · multi-season background only', url: 'https://www.taptap.cn/moment/854814412744165868' },
};

type Source = keyof typeof guides;
type Scope = 'vanguardHand' | 'hiddenEnd' | 'late' | 'notLate' | 'guarded' | 'shopOnly'
  | 'wang' | 'gravel' | 'speed' | 'orchid' | 'vanguard' | 'caster' | 'guard' | 'defender'
  | 'sniper' | 'medic' | 'specialist' | 'supporter' | 'hpCaster' | 'hpDefender' | 'hpSniper'
  | 'hpSpecialist' | 'hpSupporter'
  | 'floor3' | 'd15e1' | 'd15e2' | 'd15e3' | 'lateAssault' | 'assault' | 'assaultStart' | 'traderStart'
  | 'ranged' | 'early' | 'afterStart' | 'mid' | 'firstShop' | 'secondShop' | 'intro'
  | 'qiubai' | 'hoederer' | 'ulpianus' | 'gummy' | 'uika' | 'elemental' | 'flying' | 'refund'
  | 'opening' | 'ending1' | 'ending2' | 'ending3' | 'ranged15' | 'ranged15start' | 'ranged15end2'
  | 'withWood' | 'withSilverAsh' | 'medicBook' | 'medicTarget' | 'supertrader' | 'earlyTrader' | 'strongholds' | 'general';
export type GuideNote = {
  source: Source;
  text: string;
  when?: Scope;
  effectMatch?: boolean;
  tier?: 'Priority' | 'Consider' | 'Pass';
};

export interface GuideContext {
  floor: number;
  ending?: string;
  difficulty?: number;
  squad?: string;
  team?: string[];
  professions?: string[];
  branches?: string[];
  owned?: string[];
  materials?: Record<string, number>;
  shopping?: boolean;
}

const priority = (source: Source, text: string, when?: Scope): GuideNote => ({ source, text, when, tier: 'Priority' });
const consider = (source: Source, text: string, when?: Scope): GuideNote => ({ source, text, when });
const pass = (source: Source, text: string, when?: Scope): GuideNote => ({ source, text, when, tier: 'Pass' });
const candidate = () => consider('jp', 'Listed as a class alternative.');
const carry = () => priority('central', 'Cover the hounds from F7 facing left when this is your only carry.', 'ending1');

export const openingTeams: { set: string; names: string[]; sources: Source[]; tip: string }[] = [
  { set: 'First Move Advantage', names: ['Myrtle', 'May', 'Wang'], sources: ['jp', 'cn'], tip: 'Myrtle funds deployments. May covers air while Wang sets traps.' },
  { set: 'Steady Win', names: ['Mechanist', 'Click', 'May'], sources: ['en'], tip: 'Check Mechanist’s Hope discount. Aim for a damage dealer on Floor 2.' },
  { set: 'Steady Win', names: ['Gummy', 'Click', "Wiš'adel"], sources: ['jp', 'central'], tip: 'Gummy holds the lane. Use Click for flying enemies.' },
  { set: 'Flexible Deployment', names: ['Myrtle', 'Deepcolor', 'Wang'], sources: ['jp', 'central', 'wiki', 'en11'], tip: 'Use summons to hold enemies on the traps.' },
  { set: 'Indestructible', names: ['Gummy', 'Click', "Kal'tsit Esperanta"], sources: ['tap'], tip: 'Start with healing and Arts damage. Look for Mechanist on Floor 2.' },
  { set: 'Flexible Deployment', names: ['Myrtle', 'Tragodia', 'Shaw'], sources: ['en11'], tip: 'An alternative to Wang with control from Tragodia and Shaw.' },
  { set: 'Flexible Deployment', names: ['Snegurochka', 'Deepcolor', 'Angelina the Mellow Wish'], sources: ['wiki'], tip: 'Deploy Snegurochka first. Stall with tentacles while Angelina attacks.' },
  { set: 'Indestructible', names: ['Mechanist', 'Click', "Kal'tsit Esperanta"], sources: ['en11'], tip: 'Unlock Mechanist’s Hope discount first.' },
  { set: 'Steady Win', names: ['Mechanist', 'Click', "Wiš'adel"], sources: ['en11'], tip: 'Use the Mechanist discount with the Sniper or Defender squad bonus.' },
  { set: 'Indestructible', names: ['Mechanist', 'Pudding', 'Chestnut'], sources: ['en11'], tip: 'Supertrader start after fully upgrading Mechanist and the talent tree.' },
];

const picks: Record<string, GuideNote[]> = {
  Myrtle: [priority('cn', 'Opening Vanguard for DP.', 'opening'), priority('jp', 'Funds a Wang start.', 'opening'), candidate()],
  Ines: [priority('cn', 'Reveal invisible threats on the way to ending 3.', 'ending3')],
  May: [priority('cn', 'Opening Sniper.', 'opening'), consider('jp', 'Anti-air and slow for a Wang start.', 'opening'), candidate()],
  Click: [consider('cn', 'Low-cost Caster pick.'), candidate(), consider('en', 'Supports a Mechanist start.', 'opening')],
  Gummy: [consider('cn', 'Early blocker for Resident Strongholds.', 'strongholds'), candidate(), consider('tap', 'Supports a Medic-led start.', 'opening')],
  Gnosis: [priority('tap', 'With SilverAsh already recruited, prioritize Gnosis for control.', 'withSilverAsh'), consider('cn', 'Control along the way and amplify damage for endings 2 and 3.'), candidate()],
  Mizuki: [priority('cn', 'Control the ending 2 fight.', 'ending2'), priority('ranged', 'Swap Wang for Mizuki to control the boss.', 'ranged15end2')],
  Nightingale: [consider('cn', 'Second Medic for ending 3.', 'ending3'), consider('ranged', 'Extra healing for the device fight.', 'ranged15end2')],
  Ptilopsis: [consider('cn', 'Second Medic for ending 2.', 'ending2')],
  Wang: [priority('cn', 'The author opens with a max-potential Wang.', 'opening'), priority('jp', 'Start with Myrtle and either May or Deepcolor.', 'opening'),
    priority('central', 'Pair with Deepcolor and Myrtle.', 'opening'), carry(), candidate()],
  "Wiš'adel": [priority('jp', 'Start with Gummy and Click. Cover air separately.', 'opening'),
    priority('central', 'Alternative to a Wang start.', 'opening'), priority('ranged', 'Open alongside Mechanist on Tactical Ranged.', 'ranged15start'), carry(), candidate()],
  'Angelina the Mellow Wish': [priority('en', 'A self-sufficient damage dealer with air coverage.'), consider('cn', 'Useful on the third ending.', 'ending3')],
  Mechanist: [priority('en', 'Start with May and Click if his discount is unlocked.', 'opening'),
    priority('jp', 'Recruit for blocking and timed summons.'), priority('tap', 'Reserve a Defender voucher for him. Floor 2 is fine.'),
    priority('ranged', 'Add him to the Wiš’adel opener.', 'ranged15start')],
  Tragodia: [priority('cn', 'First Supporter choice for sustained control with S1.'), priority('jp', 'S2 draws tough enemies into a stall.')],
  "Kal'tsit Esperanta": [priority('jp', 'S2 attacks and heals in the same area.'), priority('tap', 'Heal the devices during ending 2.', 'ending2'),
    priority('ranged', 'Pick up alongside Archetto after the opener.', 'ranged15')],
  Archetto: [priority('ranged', 'Follow the Wiš’adel opener with another Sniper.', 'ranged15')],
  'Leizi the Thunderbringer': [priority('cn', 'First Guard for ending 3.', 'ending3'), candidate()],
  'Specter the Unchained': [consider('tap', 'Consider as a laser counter.', 'ending3')],
  Heavyrain: [consider('tap', 'Consider as a laser counter.', 'ending3')],
  "Ch'en the Dawnstreak": [priority('tap', 'First Guard pick during the run.'), candidate()],
  'SilverAsh the Reignfrost': [priority('tap', 'Prioritize the Vanguard ticket and look for Gnosis.'), candidate()],
  'Exusiai the New Covenant': [candidate()],
  'Pramanix the Prerita': [candidate()],
  'Hoshiguma the Breacher': [candidate()],
  'Togawa Sakiko': [candidate()],
  Shaw: [candidate()], Snegurochka: [candidate()], Sussurro: [candidate()], Closure: [candidate()],
  Suzuran: [consider('cn', 'Supporter alternative after Tragodia and Gnosis.')],
  Deepcolor: [priority('jp', 'Summons for the Flexible Deployment start.', 'opening'), consider('central', 'Pair with Myrtle and Wang.', 'opening')],
  Nowell: [priority('kr', 'Preferred for repeated SP recovery if Revised Training is still usable.', 'medicBook')],
  Ukusik: [consider('kr', 'Chain healing can distribute SP with Revised Training.', 'medicBook'), candidate()],
};

const earlyShop = () => priority('en', 'Worth buying while saving for Floor 2.', 'opening');
const items: Record<string, GuideNote[]> = {
  rogue_6_relic_cargo_2: [priority('cn', 'Build up Parts for the team stat bonus.'), earlyShop(), consider('shop', 'Can wait in early collection runs if damage is already sufficient.', 'earlyTrader')],
  rogue_6_relic_cargo_4: [priority('cn', 'Visit the marked node each floor for a rare Native.'), earlyShop(), priority('shop', 'Keep buying into Native income even in midgame.', 'supertrader')],
  rogue_6_relic_fight_25: [priority('cn', 'Take the HP and ATK bonus if you can handle occasional double-HP enemies.'), consider('shop', 'Lower priority in an early economy run.', 'earlyTrader')],
  rogue_6_relic_legacy_142: [priority('cn', 'Only if you can afford +3 DP per deployment.')],
  rogue_6_relic_assign_6: [priority('kr', 'Promote Nowell or Ukusik to restore SP on heals. Check promotion eligibility.', 'medicTarget')],
  rogue_6_relic_legacy_93: [priority('shop', 'Buy early to reach the level 10 payout.', 'earlyTrader')],
  rogue_6_relic_legacy_113: [priority('shop', 'More choices for a collection run.', 'earlyTrader')],
  rogue_6_relic_legacy_59: [pass('shop', 'Slow to earn back the purchase price.', 'earlyTrader')],
  rogue_6_relic_fight_26: [pass('shop', 'Save the purchase cost for faster returns.', 'earlyTrader')],
  rogue_6_scrap_G_01: [pass('cn', 'Low priority if you want help in this run.')],
  rogue_6_scrap_G_04: [priority('cn', 'Hold until later to build value.'), consider('en', 'Recruit often to raise its sale value.')],
  rogue_6_scrap_G_06: [pass('cn', 'Usually sell immediately to avoid shattering it.'), consider('en', 'Hold if you can reliably clear battles perfectly.')],
  rogue_6_scrap_G_07: [priority('cn', 'Entangled Wood gains value from the extra Parts. Leave room for the Mossballs.', 'withWood')],
  rogue_6_scrap_G_09: [priority('en', 'High-value Face-Off reward.'), priority('cn', 'Keep for Part gains and sell later.')],
  rogue_6_scrap_M_11: [priority('en', 'Reach an Obscure Trader without following the normal path.')],
};

// Keep the source and run restriction on the group. Names are exact EN roster
// keys, including alternate forms. A mention alone never upgrades a tier.
function operators(source: Source, when: Scope | undefined, rows: Record<string, string>, tier: GuideNote['tier'] = 'Consider') {
  for (const [name, text] of Object.entries(rows)) (picks[name] ??= []).push({ source, when, text, tier });
}

operators('cn8', undefined, {
  Myrtle: 'Budget DP generation.', Sussurro: 'Low-rarity burst healing.', Purestream: 'Budget Medic alternative.',
  Humus: 'Low-rarity Guard option.', Gummy: 'Budget Defender with healing.', Gravel: 'Cheap redeployable Specialist.',
  May: 'Budget Sniper with control.', Click: 'Budget Caster.', Deepcolor: 'Low-rarity Summoner.',
});
operators('cn8', 'floor3', { Shaw: 'An E1 push can move the gold on the Floor 3 bird fight.' });
operators('cn8', 'ending3', { Ukusik: 'Five-star counter for this ending.', Heavyrain: 'Alternative if Ukusik is unavailable.' });
operators('cnrs10', undefined, {
  Mechanist: 'Top Defender in this pre-DLC ranking.', "Kal'tsit Esperanta": 'S2 slows enemies while she heals from the air.',
  'Angelina the Mellow Wish': 'Strong through the middle floors and can hold a lane during the ending fight.',
}, 'Priority');
operators('cnrs6', 'afterStart', { Mizuki: 'Prefer Mizuki to a late Wang recruit after the opener.' });
operators('cn5', 'assaultStart', { "Ch'en the Dawnstreak": 'Open with a Guard to ease pressure on later Guard vouchers.', Closure: 'Ranged damage and a flexible tactical point.' }, 'Priority');
operators('cn5', 'assault', {
  Bellone: 'Later burst and control alongside Closure.', 'Młynar': 'An alternative damage dealer who can cover air.',
  Hoederer: 'Look for Golden Prairie before committing to this boss tank.',
  Ulpianus: 'Time S3 to redirect attacks and return to healing range.',
  'Leizi the Thunderbringer': 'Takeoff and landing effects add damage to S1.',
  Ines: 'Reveal enemies and redeploy as bait.', Qiubai: 'Stack attack speed or skill refunds for repeated boss control.',
});
operators('cn5', 'ulpianus', { Ptilopsis: 'Speed up skill recovery when Ulpianus returns to healing range.' });
operators('cn5', 'lateAssault', { 'Togawa Sakiko': 'Late boss burst for the third ending.', 'Misumi Uika': 'Buff Sakiko, Closure or Bellone.' });

operators('wiki', undefined, {
  Mitm: 'Produce decoys repeatedly.', Beanstalk: 'Combine ranged attacks with a crab that can absorb a hit.',
  'SilverAsh the Reignfrost': 'Pair S2 with Gnosis for Freeze and reveal.',
  Closure: 'Covers ranged damage, blocking and healing with one voucher.',
  Qiubai: 'Attack speed helps S1 Bind more often.', 'Leizi the Thunderbringer': 'Time takeoffs and landings to trigger collectibles.',
  'Hoshiguma the Breacher': 'Durable damage dealer without specific collectible requirements.',
  Gummy: 'Block and heal while short on Medics.', 'Violet Mizutsune Orchid': 'Budget for E2 before relying on fast redeployment.',
  May: 'Stun low-altitude enemies.', Click: 'Use drone stuns against low-altitude enemies.',
  Skybox: 'Repeated takeoffs trigger airborne effects and cover air.', Mantra: 'Skill-end SP recovery lets S1 repeat elemental damage.',
  'Pramanix the Prerita': 'Use snowfall to expose disguised enemies.',
  Haruka: 'Increase survival across the team.', 'Misumi Uika': 'Buff healers and attackers together.',
  Quercus: 'S1 supplies sustained healing. Use S2 for extra SP.',
  Gnosis: 'S3 freezes a group before it can attack.', Tragodia: 'S2 and S3 control crowds. Try S1 with SP refunds.',
  "Wiš'adel": 'Use summons to scout disguised threats. SP refunds support frequent S1 use.',
});
operators('wiki', undefined, { Mechanist: 'E1 expands Part capacity and E2 grants Structural Principle.', "Kal'tsit Esperanta": 'Airborne healing, stalling and area damage.' }, 'Priority');
operators('wiki', 'early', { Sussurro: 'Save S2 for emergencies or heavy hits.', Ines: 'Start on one lane and redeploy to a second lane.' });
operators('wiki', 'opening', { Snegurochka: 'Deploy first in the Angelina opener.', Deepcolor: 'Stall with tentacles alongside Wang or Angelina.', 'Angelina the Mellow Wish': 'Pair with Snegurochka and Deepcolor.' });
operators('wiki', 'ranged', { Fiammetta: 'Her HP drain sets up chain healing from Ukusik. Check the α module.', Typhon: 'Long-range single-target damage with the α module.' });
operators('wiki', 'medicBook', { Mon3tr: 'Start a chain heal on a reconstruction.', Nowell: 'S2 restores SP with flexible placement.', Ukusik: 'S2 combines camouflage and SP recovery on heals.' });
operators('wiki', 'ending2', {
  Shu: 'Bring a healing Defender to sustain the front line.', 'Swire the Elegant Wit': 'S1 can supplement device healing.',
  Mizuki: 'Use the α module to interrupt with pulls.', Shaw: 'Use S2 to interrupt if Mizuki is unavailable.',
  Nightingale: 'Save S3 and decoys for Arts damage.', 'Civilight Eterna': 'Spend spare Hope on S3 for extra survival.',
});
operators('wiki', 'ending3', {
  Heavyrain: 'Hide adjacent allies with S2.', Botani: 'Apply Corrosion in phase one to help physical attackers.',
  Contrail: 'Time takeoff to redirect the boss away from the team.', 'Civilight Eterna': 'Try S3 if Hope and Supporter vouchers are plentiful.',
  Nightingale: 'Use S3 against Arts damage and cages as decoys.',
});
operators('wiki', 'd15e1', {
  Mechanist: 'Share roar damage with summons.', "Wiš'adel": 'Clear hounds before they overwhelm the blockers.',
  Skybox: 'Clear groups from the air.', 'Hoshiguma the Breacher': 'Keep a durable blocker in the damage share.',
  Haruka: 'Sustain the group through the roar.', 'Angelina the Mellow Wish': 'Stay airborne and bring a separate blocker.',
  "Ch'en the Dawnstreak": 'Burst the boss while the lane is secure.',
}, 'Priority');
operators('wiki', 'd15e1', { Gummy: 'Backup blocker with healing.', Tragodia: 'Control the wave.', Wang: 'Trap the hounds.' });
operators('wiki', 'd15e2', {
  Shaw: 'Push with S2 to cancel the cast.', "Kal'tsit Esperanta": 'Use S3 to heal the devices.',
  Skybox: 'Clear additional enemies.', Haruka: 'Use S3 to keep the group alive.', Shu: 'Keep the device healed.',
  Gnosis: 'Amplify damage before activation.', "Ch'en the Dawnstreak": 'Burst during the opening.',
  Mizuki: 'Interrupt with α module pulls.', Tragodia: 'Use S2 or S3 to hold the line.',
  Thumpy: 'Redirect movement with the conveyor.', Nightingale: 'Cover Arts damage with S3.',
}, 'Priority');
operators('wiki', 'd15e3', {
  Heavyrain: 'Use S2 to camouflage nearby allies.', Haruka: 'Use a permanent tile.', 'Angelina the Mellow Wish': 'Stay airborne as tiles disappear.',
  Tragodia: 'Control the boss with camouflage support.', Mitm: 'Use the cart as a decoy.',
  Thumpy: 'Apply S3 early to lower DEF.', Botani: 'Lower DEF during phase one.',
  Contrail: 'Time takeoff away from the team.', Ukusik: 'Use S2 to camouflage allies.',
  "Kal'tsit Esperanta": 'Maintain airborne healing.', 'Leizi the Thunderbringer': 'Take off when the boss disappears.',
  "Ch'en the Dawnstreak": 'Burst after DEF reduction.', Closure: 'Slow the boss.', Nightingale: 'S3 mitigates Arts damage only.',
}, 'Priority');
operators('wiki', 'd15e3', { Mon3tr: 'Use S3 in the first two phases.', Wang: 'Set traps in advance.', Mechanist: 'Tank early pressure.' });
operators('jp7', 'opening', { "Ch'en the Dawnstreak": 'First-clear opener.', Wang: 'Trap-based opener.', "Wiš'adel": 'Ranged first-clear opener.', Tragodia: 'Alternative for a first clear.' });
operators('jp7', undefined, { Ines: 'Reveal invisible enemies.', 'SilverAsh the Reignfrost': 'Bring reveal for stealth threats.' });
operators('kw', undefined, { Mizuki: 'Useful on multiple stages during the climb.' });
operators('kw', 'ending3', { Heavyrain: 'Protect allies from targeting with camouflage.' });
operators('en11', 'opening', { Myrtle: 'Start with Deepcolor or Tragodia.', Shaw: 'Pair with Myrtle and Tragodia.', Tragodia: 'Control option in Flexible Deployment.', Mechanist: 'Check Mechanist’s Hope discount before pairing with a second six-star.', Click: 'Budget Caster for the Mechanist opener.' });
operators('en11', 'traderStart', { Pudding: 'Pair with Chestnut and a fully upgraded Mechanist.', Chestnut: 'Budget Medic for the upgraded Mechanist start.' });
operators('en15a', 'ending3', {
  "Kal'tsit Esperanta": 'S3 healer for the boss.', Nightingale: 'Use S3 to protect the team.',
  Haruka: 'Use S2 for sustain.', Ukusik: 'Pair S2 with Medic training.', Mechanist: 'Tank the right side.',
  Tragodia: 'S1 keeps enemies under control.', Gravel: 'Redeploy to bait attacks.',
  Gummy: 'Use Defender training to sustain a stall.', 'Swire the Elegant Wit': 'With the IS module, face away to stall a lone Wind Listener.',
});
operators('wiki', 'd15e2', { 'Angelina the Mellow Wish': 'Clear adds from the air. Bring a device healer separately.' });
operators('en15a', 'ending3', { 'Angelina the Mellow Wish': 'Time takeoff to bait the laser when HP is low.' });
operators('cnrs10', undefined, { Bellone: 'Situational damage pick.', Mantra: 'Consider for an elemental lineup.', Ines: 'Situational Vanguard pick.', Haruka: 'Situational survival pick.' });

operators('reshape', 'ending2', {
  "Ch'en the Dawnstreak": 'Attack from below to avoid side damage reduction.',
}, 'Priority');
operators('reshape', 'ending2', {
  "Kal'tsit Esperanta": 'Heal the devices for true damage.', Haruka: 'Support the device healers.',
  Gummy: 'Heal from a ground tile.', Shu: 'Help heal devices from the ground.',
  Tragodia: 'Control option for Reshape.', 'Hoshiguma the Breacher': 'Defender pick for the front line.',
  'SilverAsh the Reignfrost': 'Vanguard option for this ending.', 'Eyjafjalla the Hvít Aska': 'Alternative Medic for the device fight.',
  Typhon: 'Reach the target from a distance.',
});
operators('central', undefined, {
  Mechanist: 'First Defender on the general draft chart.', "Wiš'adel": 'First Sniper choice.',
  'Pramanix the Prerita': 'First Caster choice.', "Kal'tsit Esperanta": 'First Medic choice.',
  Tragodia: 'First Supporter choice.', Wang: 'First Specialist choice.',
}, 'Priority');
operators('central', undefined, {
  Myrtle: 'Budget Vanguard.', Snegurochka: 'Budget Vanguard.', 'SilverAsh the Reignfrost': 'Six-star Vanguard option.',
  Closure: 'Six-star Vanguard option.', "Ch'en the Dawnstreak": 'One of the three leading Guards.',
  'Togawa Sakiko': 'One of the three leading Guards.', 'Leizi the Thunderbringer': 'One of the three leading Guards.',
  Windscoot: 'Budget Guard alternative.', Humus: 'Budget Guard alternative.',
  'Hoshiguma the Breacher': 'Second Defender after Mechanist.', Gummy: 'Budget alternative to the six-star Defenders.',
  May: 'Budget Sniper alternative.', Click: 'Budget Caster alternative.', Pudding: 'Budget Caster alternative.',
  Ukusik: 'Second Medic choice.', Sussurro: 'Budget Medic alternative.', Gnosis: 'Second Supporter after Tragodia.',
  Deepcolor: 'Budget Supporter alternative.', Roberta: 'Budget Supporter alternative.',
  'Exusiai the New Covenant': 'Second Specialist after Wang.', Rope: 'Budget Specialist alternative.',
  Shaw: 'Budget Specialist alternative.', Gravel: 'Budget Specialist alternative.',
});
operators('low', undefined, {
  Myrtle: 'Often enough DP for the whole run.', Beanstalk: 'Use the crab to intercept hounds.',
  Gummy: 'Block, heal and stun while keeping HP high.', Shaw: 'Use displacement against boars and gold bars.',
});
operators('low', 'ending3', { Quartz: 'High HP can draw the laser. Bring enough healing.', Gravel: 'Use repeated deployments to bait the cross attack.' });
operators('low', 'floor3', { Contrail: 'Time takeoff against the bird boss.' });
operators('low', 'general', {
  Yato: 'Cheap redeployment.', Mousse: 'S1 lowers enemy ATK.', Arene: 'Cover air with a Guard.',
  Matterhorn: 'Tank Arts damage.', Cuora: 'Tank physical attacks.', Indigo: 'Low-cost Bind.',
  Haze: 'Reduces RES but needs protection.', Perfumer: 'Global regeneration can support Humus.',
  Podenco: 'Choose healing or Silence.', 'U-Official': 'Stun on deployment.', Jaye: 'Redeploy for damage.',
  'Friston-3': 'Emergency blocker.', 'Luo Xiaohei': 'Can supply SP through kills.',
  'PhonoR-0': 'Supplement damage with a low-rarity Robot.',
});

function itemGroup(source: Source, when: Scope | undefined, rows: Record<string, string>, tier: GuideNote['tier'] = 'Consider') {
  for (const [key, text] of Object.entries(rows)) (items['rogue_6_' + key] ??= []).push({ source, when, text, tier });
}

itemGroup('wiki', undefined, {
  relic_cargo_1: 'Expand capacity before investing in Natives.',
  relic_cargo_2: 'A full Receptacle makes the HP and ATK bonus especially valuable.',
  relic_cargo_5: 'Spend the last charge to generate another Artifact.',
  relic_cargo_6: 'Use the last charge for an Energy-free move.',
  scrap_M_11: 'Save flexible jumps for distant destinations. Check Mechanist upgrades.',
  scrap_M_03: 'Three short jumps for a low price.',
  scrap_G_09: 'Grow it with cheap Parts. Cash out by the last shop.',
}, 'Priority');
itemGroup('wiki', undefined, {
  relic_legacy_60: 'Keep Ingots after selling Natives to fuel attack speed. Lower value if funds are tight.',
  scrap_M_04: 'Explore near the exit before this free jump expires.',
  scrap_M_07: 'Use before leaving the floor if a random detour is safe.',
  scrap_M_09: 'Jump to a non-combat node to gain 2 Hope.',
  scrap_M_08: 'Reserve the free jump for a distant exit or Trader.',
  scrap_M_10: 'Keep a charge to reach a Trader when your Natives are ready to sell.',
  scrap_G_02: 'Pick when several fights remain before the next shop.',
  scrap_G_03: 'Buy when many tiles are still hidden.',
  scrap_G_05: 'Hold as a fallback and sell when short of space.',
  scrap_G_07: 'Leave room for three Mossballs and sell the extras.',
  scrap_G_10: 'Sell early before movement erodes its value.',
  scrap_G_11: 'Valuable if obtained. Avoid forcing the special battle reward.',
  scrap_P_01: 'Equip a movement Artifact for a combat node to collect the reward.',
  scrap_P_02: 'Plan a non-combat stop with a movement Artifact.',
  scrap_P_03: 'Use an Artifact for the next move to gain Shield.',
  scrap_P_04: 'Use an Artifact to enter fights for extra attack speed.',
  scrap_P_05: 'Buy if you can reach Wish Fulfilled with an Artifact.',
  scrap_P_06: 'Save an Artifact for Lost and Found. Multiple copies stack.',
});
itemGroup('wiki', 'early', { scrap_G_04: 'Recruit often to increase resale value.', relic_cargo_4: 'Take early and visit marks that fit the route.' }, 'Priority');
itemGroup('wiki', 'firstShop', {
  relic_legacy_59: 'Buy early for battle income if enough remains for Floor 2.',
  relic_fight_26: 'Early income and EXP can offset the tougher elites.',
}, 'Priority');
itemGroup('wiki', 'secondShop', { scrap_G_01: 'Grow Seeds before buying more movement. Reserve money for the next shop.' }, 'Priority');
itemGroup('wiki', 'elemental', { relic_fight_21: 'Use with elemental damage dealers.' });
itemGroup('wiki', 'uika', { relic_assign_8: 'Promote Misumi Uika to reduce enemy DEF and RES in range.' });
itemGroup('wiki', 'medicTarget', { relic_assign_6: 'Use Nowell or Ukusik to recover SP through healing.' }, 'Priority');
itemGroup('cn5', 'qiubai', { relic_fight_28: 'Repeat S1 with skill-end SP if attack speed is low.', relic_legacy_60: 'Use attack speed to shorten gaps between Binds.' });
itemGroup('cn5', 'hoederer', { relic_fight_27: 'Support Hoederer’s skill cycle for tanking.' });
itemGroup('cn5', 'ulpianus', { relic_assign_3: 'Give Ulpianus an extra life when promoting him.' });
itemGroup('cnrs10', undefined, { scrap_G_03: 'Favored Native in this pre-DLC run report.', scrap_P_03: 'Favored Shield pickup. Move with an Artifact to trigger it.' }, 'Priority');
itemGroup('kw', 'early', { scrap_G_04: 'Start building sale value early.', scrap_G_06: 'Start growing early if you can keep a perfect record.' }, 'Priority');
itemGroup('kw', 'mid', {
  scrap_M_10: 'Visit another shop to sell Natives instead of paying for repeated refreshes.',
  scrap_P_05: 'Consider with space for reward Parts and a route to Wish Fulfilled.',
  scrap_P_06: 'Consider with space for reward Parts and a route to Lost and Found.',
});
itemGroup('kw', undefined, {
  scrap_M_01: 'Basic straight jump. Prefer higher-grade movement when available.',
  scrap_M_02: 'A diagonal option can beat a redundant straight jump.',
  scrap_M_06: 'Pair long straight jumps with a diagonal option.',
});
itemGroup('kw', undefined, { scrap_M_12: 'High-value golden exit pickup for extending the route.' }, 'Priority');
itemGroup('en11', undefined, { scrap_G_08: 'Sell surplus Mossballs to free slots.' }, 'Pass');
itemGroup('kw', undefined, { scrap_G_08: 'Low resale value. Free the slot.' }, 'Pass');
itemGroup('en11', 'secondShop', { scrap_G_04: 'Buy multiple copies before recruiting.' }, 'Priority');
itemGroup('en11', undefined, { scrap_G_09: 'Feed it cheap Parts.', scrap_P_06: 'Take an Artifact into Lost and Found.' });
itemGroup('jp7', 'intro', { relic_fight_29: 'Look for the low-difficulty bonus after a failed expedition.' });
itemGroup('jp7', 'ending2', { relic_final_1: 'Pair with β to reveal the Transformer.', relic_final_2: 'Pair with α to reveal the Transformer.' }, 'Priority');
itemGroup('jp7', 'ending3', {
  relic_final_3: 'Secure the Beacon while the route is open.',
  relic_final_4: 'Protect tiles against the first Maw attack.',
  relic_final_5: 'Reduce Maw damage.', relic_final_6: 'Keep deployment available during Maw.',
}, 'Priority');
itemGroup('en15a', 'ending3', { relic_cargo_2: 'Counter the Beacon HP penalty with Parts.', relic_final_5: 'Prioritize reducing Maw damage.' }, 'Priority');
itemGroup('en15a', 'gummy', { relic_assign_4: 'Promote Gummy for SP on hit during a long stall.' });

itemGroup('cage', 'early', { scrap_G_12: 'Keep for hound encounters. Breath of the Scarlet Moss can give 30 Ingots and Lignum Vitae can give 5 Energy.' });
itemGroup('jp7', 'opening', { scrap_M_11: 'Promote Mechanist with the relevant proficiency upgrade to start with three jumps.' }, 'Priority');
itemGroup('wiki', 'vanguard', { relic_assign_1: 'Prefer short, repeatable skills to stack ATK. Check promotion eligibility.' });
itemGroup('wiki', 'caster', { relic_assign_2: 'Fast hits stack RES reduction for Arts teams. Check promotion eligibility.' });
itemGroup('wiki', 'guard', { relic_assign_3: 'Give a frontline Guard an extra life. Check promotion eligibility.' });
itemGroup('wiki', 'defender', { relic_assign_4: 'Promote a frequent blocker such as Gummy to gain SP on hit.' });
itemGroup('wiki', 'sniper', { relic_assign_5: 'Favor rapid hits into armor. Check Skybox for promotion.' });
itemGroup('wiki', 'medic', { relic_assign_6: 'Frequent multi-target healing generates SP. Check promotion eligibility.' });
itemGroup('wiki', 'specialist', { relic_assign_7: 'Promote a Specialist you plan to redeploy often.' });
itemGroup('wiki', 'supporter', { relic_assign_8: 'Promote a Supporter whose range overlaps the fight to help Arts and physical damage.' }, 'Priority');
itemGroup('low', 'gravel', { relic_assign_7: 'Promote Gravel to redeploy her for repeated boss attacks.' }, 'Priority');
itemGroup('ratings', 'wang', { relic_fight_1: 'The author favors this for Wang’s first-hit damage.' }, 'Priority');
itemGroup('ratings', undefined, {
  relic_fight_8: 'Useful Barrier alternative to raw HP if you can avoid damage.',
  relic_fight_4: 'One of the better kill effects, but the attack speed window is short.',
  relic_fight_9: 'Good damage boost if you can keep Barrier active.',
});
itemGroup('ratings', undefined, {
  relic_fight_3: 'Unpredictable camouflage can redirect attacks to vulnerable allies.',
  relic_fight_5: 'Skill kills often waste the SP refund.',
  relic_fight_6: 'The reviewer found the healing too small to rely on.',
}, 'Pass');

itemGroup('kw', 'wang', { relic_fight_1: 'Count only the traps placed by Wang’s talent for this bonus.' }, 'Priority');
itemGroup('kw', 'early', { relic_cargo_4: 'Visit marked nodes early for high-value Natives.' }, 'Priority');
itemGroup('kw', undefined, {
  relic_cargo_1: 'More room means more flexibility for trading.',
  relic_cargo_2: 'Strong value for the price as the Receptacle fills.',
  relic_cargo_5: 'Use up Artifacts to keep replenishing them.',
  relic_cargo_6: 'Plan Energy-free moves around final charges.',
  relic_artifact_4: 'Overlap attack ranges to stack the ATK bonus.',
  scrap_G_09: 'Buy and sell cheap Parts to grow the Wood before cashing out.',
}, 'Priority');
itemGroup('kw', 'hiddenEnd', {
  relic_legacy_81: 'Improve healing for the ending fight.',
  relic_legacy_82: 'Amplify heals to sustain the boss fight.',
  relic_legacy_83: 'Increase healing and reduce Elemental Injury.',
}, 'Priority');
itemGroup('kw', 'hpDefender', { relic_legacy_69: 'Boost Defender HP and RES against the third boss.' }, 'Priority');
itemGroup('kw', 'vanguardHand', { relic_hand_1: 'Pair with Blunt Claws – Hot Iron for team SP.' }, 'Priority');
itemGroup('kw', 'guarded', {
  relic_book_1: 'Trigger the Hand bonus when a matching Vanguard uses a skill.',
  relic_fight_27: 'Cycle Vanguard skills for more Hand triggers.',
  relic_fight_28: 'Use the larger SP refund to keep the Hand triggering.',
});
itemGroup('kw', 'shopOnly', {
  relic_fight_13: 'Trade HP for Barrier alongside low-HP bonuses.',
  relic_fight_14: 'Consider for attackers who can stay at low HP.',
  relic_fight_15: 'Low HP can speed up skills.',
  relic_legacy_102: 'Consider for the low-HP attack speed bonus.',
});
itemGroup('kw', undefined, {
  relic_fight_12: 'Extra Barrier can save a unit after a heavy hit.',
  relic_legacy_118: 'Repeated hits can fuel skills while holding a lane.',
  relic_artifact_3: 'A Hunt converts the Sap into Hound-Blood Sap. Check the Energy cost first.',
  scrap_M_05: 'Covers both straight and diagonal movement when the route is unclear.',
  scrap_G_01: 'Growing a Seed can yield a rare Native.',
  scrap_G_02: 'Fallback income when stronger Natives are missing.',
  scrap_G_03: 'Fallback income as you uncover the map.',
  scrap_G_05: 'Consider selling once its value exceeds 20.',
  scrap_G_10: 'Cash out at the first opportunity.', scrap_G_11: 'Sell promptly for a large payout.',
});
itemGroup('kw', undefined, {
  relic_fight_18: 'Counts simultaneous flyers. Repeated takeoffs do not stack the bonus.',
  relic_assign_10: 'Losing the next recruit’s skill is too risky.',
  scrap_G_07: 'The author prefers to free the slot because the Moss grows slowly.',
}, 'Pass');
itemGroup('kw', 'notLate', { scrap_P_04: 'Free the slot early if the bonus is not needed.' }, 'Pass');
itemGroup('kw', 'late', { scrap_P_04: 'Save the combat speed bonus for the later floors.' });

// An EN effect fitting a guide's broader advice is weaker evidence than a
// named pick. Keep variants addressable without counting them as direct tips.
function effects(source: Source, when: Scope, keys: string[], text: string) {
  for (const key of keys) (items['rogue_6_relic_' + key] ??= []).push({ source, when, text, effectMatch: true });
}
effects('en15a', 'ending3', [
  ...[27, 29, 31].flatMap(n => ['', '_a', '_b', '_c'].map(s => 'legacy_' + n + s)),
  'legacy_89', 'legacy_90',
], 'Team HP helps offset the Beacon penalty.');
effects('en15a', 'ending3', ['legacy_57'], 'The HP bonus requires Shield at battle start.');
effects('wiki', 'refund', ['fight_27', 'fight_28'], 'Skill-end SP helps cycle S1 on Wiš’adel, Mantra or Tragodia.');
effects('wiki', 'flying', ['fight_16'], 'Use repeated takeoffs for extra area damage.');

effects('wiki', 'speed', [
  ...[23, 26].flatMap(n => ['', '_a', '_b', '_c'].map(s => 'legacy_' + n + s)),
  'legacy_102',
], 'Attack speed can help Qiubai Bind or Mizuki interrupt more often.');
effects('wiki', 'orchid', ['legacy_53', 'legacy_63', 'legacy_105', 'legacy_106', 'fight_7', 'artifact_6'],
  'At E2, repeated deployments can trigger this effect more often.');
effects('en15a', 'hpDefender', ['legacy_69'], 'Offset the Beacon penalty for Defenders only.');
effects('en15a', 'hpSniper', ['legacy_70'], 'Offset the Beacon penalty for Snipers only.');
effects('en15a', 'hpCaster', ['legacy_72'], 'Offset the Beacon penalty for Casters only.');
effects('en15a', 'hpSpecialist', ['legacy_76'], 'Offset the Beacon penalty for Specialists only.');
effects('en15a', 'hpSupporter', ['legacy_78'], 'Offset the Beacon penalty for Supporters only.');

export function guideIndex() {
  return {
    operators: Object.keys(picks).filter(name => picks[name].some(note => note.when !== 'general')),
    background: [...new Set([...Object.keys(picks), ...cnNotes.keys()])].filter(name => !picks[name]?.some(note => note.when !== 'general')),
    items: Object.keys(items).filter(id => items[id].some(note => !note.effectMatch)),
    effects: Object.keys(items).filter(id => items[id].every(note => note.effectMatch)),
  };
}

export function guideNotes(id: string, name: string, recruit: boolean): GuideNote[] {
  if (!recruit) return items[id] ?? [];
  const text = cnNotes.get(name);
  const notes = picks[name] ?? [];
  return text ? [...notes, { source: 'general', when: 'general', text }] : notes;
}

export const scopeNames: Record<Scope, string> = {
  hiddenEnd: 'Reshape or Reconcile',
  vanguardHand: 'With Pioneer, Charger or Strategist',
  guarded: 'With Hand of Pioneer and a matching branch',
  shopOnly: 'Shop', late: 'F4+', notLate: 'F1–3',
  wang: 'With Wang',
  gravel: 'Reconcile · with Gravel',
  speed: 'With Qiubai or Reshape Mizuki',
  orchid: 'With Violet Mizutsune Orchid',
  vanguard: 'With a Vanguard',
  caster: 'With a Caster',
  guard: 'With a Guard',
  defender: 'With a Defender',
  sniper: 'With a Sniper',
  medic: 'With a Medic',
  specialist: 'With a Specialist',
  supporter: 'With a Supporter',
  hpCaster: 'Reconcile · with Caster',
  hpDefender: 'Reconcile · with Defender',
  hpSniper: 'Reconcile · with Sniper',
  hpSpecialist: 'Reconcile · with Specialist',
  hpSupporter: 'Reconcile · with Supporter',
  floor3: 'Floor 3', opening: 'Floor 1', ending1: 'Reboot', ending2: 'Reshape', ending3: 'Reconcile',
  ranged15: 'D15 · Tactical Ranged · endings 1–2', ranged15start: 'D15 · Tactical Ranged · endings 1–2 · F1',
  ranged15end2: 'D15 · Tactical Ranged · ending 2', strongholds: 'F1 · D4+', supertrader: 'Supertrader',
  earlyTrader: 'Supertrader · F1–3 shop', medicBook: 'With Medic training', medicTarget: 'With Nowell or Ukusik',
  withWood: 'With Entangled Wood', withSilverAsh: 'With SilverAsh the Reignfrost',
  d15e1: 'D15 · Reboot',
  d15e2: 'D15 · Reshape',
  d15e3: 'D15 · Reconcile',
  lateAssault: 'Tactical Assault · F5+',
  assault: 'Tactical Assault',
  assaultStart: 'Tactical Assault · F1',
  traderStart: 'Supertrader · F1',
  ranged: 'Tactical Ranged',
  early: 'F1–2',
  afterStart: 'F2+',
  mid: 'F3–4',
  firstShop: 'F1 shop',
  secondShop: 'F2 shop',
  intro: 'D0–3',
  qiubai: 'Tactical Assault · with Qiubai',
  hoederer: 'Tactical Assault · with Hoederer',
  ulpianus: 'Tactical Assault · with Ulpianus',
  gummy: 'Reconcile · with Gummy',
  uika: 'With Misumi Uika',
  elemental: 'With Mantra',
  flying: 'With Skybox or Leizi',
  refund: 'With a skill refund target',
  general: 'General background',
};

export function guideApplies(note: GuideNote, floor: number, ending?: string, run?: GuideContext) {
  const ranged = run?.difficulty === 15 && run.squad === 'Tactical Ranged Squad';
  const trader = !!run?.squad?.startsWith('Supertrader');
  const assault = run?.squad === 'Tactical Assault Squad';
  const handTarget = !!run?.branches?.some(branch => ['Pioneer', 'Charger', 'Strategist'].includes(branch));
  switch (note.when) {
    case 'vanguardHand': return handTarget;
    case 'guarded': return handTarget && !!run?.owned?.includes('rogue_6_relic_hand_1');
    case 'hiddenEnd': return ending === 'ro6_ending_2' || ending === 'ro6_ending_3';
    case 'shopOnly': return !!run?.shopping;
    case 'late': return floor >= 4;
    case 'notLate': return floor <= 3;
    case 'wang': return !!(run?.team?.includes('Wang'));
    case 'gravel': return !!(ending === 'ro6_ending_3' && run?.team?.includes('Gravel'));
    case 'speed': return !!(run?.team?.includes('Qiubai') || (ending === 'ro6_ending_2' && run?.team?.includes('Mizuki')));
    case 'orchid': return !!(run?.team?.includes('Violet Mizutsune Orchid'));
    case 'vanguard': return !!(run?.professions?.includes('Vanguard'));
    case 'caster': return !!(run?.professions?.includes('Caster'));
    case 'guard': return !!(run?.professions?.includes('Guard'));
    case 'defender': return !!(run?.professions?.includes('Defender'));
    case 'sniper': return !!(run?.professions?.includes('Sniper'));
    case 'medic': return !!(run?.professions?.includes('Medic'));
    case 'specialist': return !!(run?.professions?.includes('Specialist'));
    case 'supporter': return !!(run?.professions?.includes('Supporter'));
    case 'hpCaster': return !!(ending === 'ro6_ending_3' && run?.professions?.includes('Caster'));
    case 'hpDefender': return !!(ending === 'ro6_ending_3' && run?.professions?.includes('Defender'));
    case 'hpSniper': return !!(ending === 'ro6_ending_3' && run?.professions?.includes('Sniper'));
    case 'hpSpecialist': return !!(ending === 'ro6_ending_3' && run?.professions?.includes('Specialist'));
    case 'hpSupporter': return !!(ending === 'ro6_ending_3' && run?.professions?.includes('Supporter'));
    case 'd15e1': return run?.difficulty === 15 && ending === 'ro6_ending_1';
    case 'd15e2': return run?.difficulty === 15 && ending === 'ro6_ending_2';
    case 'd15e3': return run?.difficulty === 15 && ending === 'ro6_ending_3';
    case 'lateAssault': return assault && floor >= 5;
    case 'assault': return assault;
    case 'assaultStart': return assault && floor === 1;
    case 'traderStart': return trader && floor === 1;
    case 'ranged': return run?.squad === 'Tactical Ranged Squad';
    case 'early': return floor <= 2;
    case 'afterStart': return floor >= 2;
    case 'mid': return floor === 3 || floor === 4;
    case 'firstShop': return floor === 1 && !!run?.shopping;
    case 'secondShop': return floor === 2 && !!run?.shopping;
    case 'intro': return run?.difficulty !== undefined && run.difficulty <= 3;
    case 'qiubai': return assault && !!run?.team?.includes('Qiubai');
    case 'hoederer': return assault && !!run?.team?.includes('Hoederer');
    case 'ulpianus': return assault && !!run?.team?.includes('Ulpianus');
    case 'gummy': return ending === 'ro6_ending_3' && !!run?.team?.includes('Gummy');
    case 'uika': return !!run?.team?.includes('Misumi Uika');
    case 'elemental': return !!run?.team?.includes('Mantra');
    case 'flying': return !!run?.team?.some(name => name === 'Skybox' || name === 'Leizi the Thunderbringer');
    case 'refund': return !!run?.team?.some(name => ["Wiš'adel", 'Mantra', 'Tragodia'].includes(name));
    case 'floor3': return floor === 3;
    case 'opening': return floor === 1;
    case 'ending1': return ending === 'ro6_ending_1';
    case 'ending2': return ending === 'ro6_ending_2';
    case 'ending3': return ending === 'ro6_ending_3';
    case 'strongholds': return floor === 1 && (run?.difficulty ?? 0) >= 4;
    case 'ranged15start': case 'ranged15': return ranged && (note.when !== 'ranged15start' || floor === 1) &&
      (ending === 'ro6_ending_1' || ending === 'ro6_ending_2');
    case 'ranged15end2': return ranged && ending === 'ro6_ending_2';
    case 'supertrader': return trader;
    case 'earlyTrader': return trader && floor <= 3 && !!run?.shopping;
    case 'withWood': return (run?.materials?.rogue_6_scrap_G_09 ?? 0) > 0;
    case 'withSilverAsh': return !!run?.team?.includes('SilverAsh the Reignfrost');
    case 'medicTarget': return !!run?.team?.some(name => name === 'Nowell' || name === 'Ukusik');
    // This promotion is immediate. Owning the book cannot qualify a later recruit.
    case 'medicBook': case 'general': return false;
    default: return true;
  }
}

export function community(id: string, name: string, recruit: boolean, run: GuideContext) {
  const notes = guideNotes(id, name, recruit);
  const active = notes.filter(n => guideApplies(n, run.floor, run.ending, run));
  const direct = active.filter(n => !n.effectMatch);
  const regions = [...new Set(direct.map(n => guides[n.source].region))];
  const negative = direct.some(n => n.tier === 'Pass');
  const mixed = negative && direct.some(n => n.tier !== 'Pass');
  // Effect matches never turn a direct caution into agreement.
  const tier: 'Arkpedia' | 'Effect match' | 'Mixed' | NonNullable<GuideNote['tier']> = !active.length ? 'Arkpedia' : !direct.length ? 'Effect match' : mixed ? 'Mixed' : negative ? 'Pass' :
    direct.some(n => n.tier === 'Priority') ? 'Priority' : 'Consider';
  const confidence = !active.length ? 'No matching guide' : !direct.length ? 'Guide category' : mixed ? 'Conflicting advice' :
    regions.length > 1 ? 'Cross-region' : new Set(direct.map(n => n.source)).size > 1 ? 'One region' : 'Single guide';
  return { tier, confidence, regions, active, notes } as const;
}

export type Evidence = ReturnType<typeof community>;

// Guide tiers come before fit. The fit value orders offers within a tier.
// Never override a route requirement, conflict, ineligible class or duplicate.
export function rankedFit(fit: number, evidence: Evidence, protectedItem = false) {
  if (fit <= 0) return fit;
  if (protectedItem) return 40 + fit;
  if (evidence.tier === 'Pass') return 0;
  const base = { Priority: 30, Consider: 20, Mixed: 10, 'Effect match': 11, Arkpedia: 10 }[evidence.tier];
  return base + Math.min(9, fit);
}

export function guideOrder(run: GuideContext) {
  const score = (op: { id: string; name: string }) => rankedFit(1, community(op.id, op.name, true, run));
  return (a: { id: string; name: string }, b: { id: string; name: string }) => score(b) - score(a);
}

const cnNotes = new Map([
  ['Ines', 'Reveals invisible enemies. Attack speed helps her generate DP.'],
  ['Myrtle', 'Low deployment cost and quick DP generation.'],
  ['SilverAsh the Reignfrost', 'Skills 2 and 3 combine damage, Freeze and cost reduction.'],
  ["Kal'tsit Esperanta", 'Combines strong healing with slows and true damage.'],
  ['Mon3tr', 'Offers both healing and true damage.'],
  ['Purestream', 'Skill 2 provides a burst of healing.'],
  ['Gravel', 'Redeploy her cheaply to draw dangerous attacks.'],
  ['May', 'Provides control and scales with damage collectibles.'],
  ['Shirayuki', 'Adds Arts damage to a Sniper pick.'],
  ['Deepcolor', 'A low-cost Summoner option.'],
  ['Gnosis', 'Freeze pairs well with SilverAsh the Reignfrost.'],
]);
