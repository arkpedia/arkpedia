// Manual review of every operator and slot in the original partial / unavailable cohort.
// Select by stable operator id and skill slot. New records must be reviewed explicitly.
// Damage includes triggered, summoned and altered attacks. Recovery includes self,
// device and elemental recovery. Hybrid actions can be conditional or mutually exclusive.
import type { Reference } from './audit-dps';

const scope = {
  utility: `
    alanna:1 aurora:1 beagle:1 bison:1 bison:2 blackd:1 blackd:2 blitz:1 branch:1 brownb:1 bubble:1 buildr:1
    cairn:1 cathy:2 cement:2 chiave:1 chilc:1 closur:1 deepcl:2 elysm:1 elysm:2 fang:1 flamtl:1 forcer:1
    forcer:2 glaze:1 grani:1 gravel:1 gravel:2 headbr:1 jcinta:1 liskam:1 makiri:1 mantic:1 mgllan:1 moeshd:1
    mortis:1 mudrok:1 myrtle:1 phatom:1 rfalcn:1 robrta:2 saga:1 scave:1 siege:1 skgoat:2 slbell:2 sleach:1 snakek:1
    sophia:1 svash2:1 swire:1 texas:1 tocka:1 tocka:2 vodfox:2 vrdant:1 wanqin:1 yak:2 yukari:2 yuki:1 zebra:2
  `,
  friendlyFire: `
    haak:2
  `,
  recovery: `
    ansel:1 ardign:1 baslin:1 baslin:2 bldsk:1 bldsk:2 breeze:1 breeze:2 bstalk:1 ccheal:1 ccheal:2 cetsyr:1
    cetsyr:3 ceylon:1 ceylon:2 cgbird:1 cgbird:2 cgbird:3 chnut:1 chnut:2 demkni:1 demkni:2 demkni:3 dolris:1
    finlpp:1 finlpp:2 flwr2:1 flwr2:2 folnic:1 glider:1 glider:2 gyuki:1 harold:1 harold:2 heidi:1 heidi:2
    hibisc:1 hmau:1 hmau:2 hpsts:1 jcinta:2 kalts2:1 kalts2:3 lisa:3 lumen:1 lumen:2 mberry:1 mberry:2
    monstr:1 myrrh:1 myrrh:2 myrtle:2 nasti:2 nasti:3 ncdeer:1 ncdeer:2 nearl:1 nearl:2 nothin:1 nowell:1
    nowell:2 papyrs:1 papyrs:2 pedro:2 peper:1 peper:2 philae:1 podego:1 quercu:1 quercu:2 rdoc:2 reckpr:1
    reckpr:2 rosesa:1 rosesa:2 sensi:1 sensi:2 shining:1 shining:2 shining:3 shu:1 shu:2 sidero:1 silent:1
    silent:2 sleach:2 slent2:1 slent2:2 slent2:3 snakek:2 sora:1 sora:2 spot:1 sunbr:1 sunbr:2 svrash:2
    swire2:1 tanya:1 taraxa:1 taraxa:2 thorn2:1 tknogi:1 tknogi:2 turdus:1 turdus:2 tuye:1 tuye:2 utage:1
    wanqin:2 whispr:1 whispr:2 xingzh:1 xingzh:2 yak:1 zebra:1
  `,
  hybrid: `
    amiya3:1 amiya3:2 ascln:3 blemsh:1 blemsh:2 blemsh:3 blkngt:1 cetsyr:2 dolris:2 excu2:3 f12yin:2 flameb:1
    folnic:2 gvial2:1 hbisc2:1 hbisc2:2 highmo:2 hodrer:1 hodrer:3 hpsts:2 hsgma2:2 humus:1 kalts2:2 kalts:1 kalts:2
    kalts:3 kirara:2 makiri:2 makoto:1 makoto:3 marcil:1 mlyss:2 monstr:3 mudrok:2 necras:3 nightm:1 oxi:2
    rdoc:1 reed2:1 reed2:2 reed2:3 renatu:1 renatu:2 shu:3 sidero:2 strong:2 surtr:3 thorn2:2 tiger:2 tinman:2
    titi:1 titi:2 titi:3 ulpia:2 varkis:2 vendla:1 vendla:2 vigil:2 zumama:3
  `,
  damage: `
    absin:1 absin:2 acdrop:1 acdrop:2 adnach:1 aglina:1 aglina:2 aglina:3 aglna2:1 aglna2:2 aglna2:3 aigis:1
    aigis:2 akafyu:1 akafyu:2 akkord:1 akkord:2 alanna:2 alga:1 alga:2 almond:1 almond:2 amgoat:1 amgoat:2
    amgoat:3 amiya2:1 amiya2:2 amiya:2 amoris:1 amoris:2 angel2:1 angel2:2 angel2:3 aosta:1 aosta:2 aphris:1
    aphris:2 aphris:3 aprl:1 aprl:2 aprot2:1 aprot2:2 archet:1 archet:2 archet:3 aroma:1 aroma:2 asbest:1
    asbest:2 ascln:1 ascln:2 ash:1 ash:2 ash:3 ashlok:1 ashlok:2 astesi:1 astesi:2 aurora:2 ayer:1 ayer:2
    bdhkgt:1 bdhkgt:2 beewax:1 beewax:2 bena:1 bena:2 bgsnow:1 bgsnow:2 bgsnow:3 bibeak:1 bibeak:2 billro:1
    billro:2 billro:3 blitz:2 blkkgt:1 blkkgt:2 blkkgt:3 blkngt:2 bluep:1 bluep:2 bpipe:1 bpipe:2 bpipe:3
    branch:2 brigid:1 brigid:2 broca:1 broca:2 brownb:2 bryota:1 bryota:2 bstalk:2 bubble:2 buildr:2 cammou:1
    cammou:2 caper:1 caper:2 catap2:1 catap2:2 catap:1 cathy:1 cement:1 cerber:1 cerber:2 cerber:3 chen2:1
    chen2:2 chen2:3 chen3:1 chen3:2 chen3:3 chiave:2 chilc:2 chimes:1 chimes:2 chyue:1 chyue:2 chyue:3
    clemnt:1 closur:2 closur:3 clour:1 clour:2 coldst:1 coldst:2 cqbw:1 cqbw:2 cqbw:3 crosly:1 crosly:2
    crosly:3 crow:1 crow:2 ctable:1 ctable:2 ctrail:1 ctrail:2 cutter:1 cutter:2 cuttle:1 cuttle:2 dagda:1
    dagda:2 delphn:1 delphn:2 demetr:1 demetr:2 demetr:3 dminon:1 dminon:2 dminon:3 doberm:1 doberm:2 durnar:1
    durnar:2 dusk:1 dusk:2 dusk:3 ebnhlz:1 ebnhlz:3 erato:1 erato:2 estell:1 estell:2 ethan:1 ethan:2 etlchi:1
    etlchi:2 etlchi:3 excu2:1 excu2:2 excu:1 excu:2 f12yin:1 f12yin:3 falco:1 fang2:1 fang2:2 fartth:1
    fartth:2 fartth:3 firwhl:1 firwhl:2 flameb:2 flamtl:2 flamtl:3 flint:1 flint:2 fmout:1 fmout:2 franka:1
    franka:2 frncat:1 frncat:2 frostl:1 frostl:2 fuze:1 fuze:2 gdglow:1 gdglow:2 gdglow:3 ghost2:1 ghost2:2
    ghost2:3 ghost:1 ghost:2 glacus:1 glacus:2 glady:1 glady:2 glady:3 glassb:1 glassb:2 glaze:2 gnosis:1
    gnosis:2 gnosis:3 grabds:1 grabds:2 grani:2 greyy2:1 greyy2:2 greyy:1 greyy:2 gvial2:2 gvial2:3 gyuki:2
    haak:1 haak:3 hadiya:1 hadiya:2 haini:1 haini:2 halo2:1 halo2:2 halo2:3 halo:1 halo:2 hamoni:1 hamoni:2
    hbound:1 hbound:2 hdbell:1 hdbell:2 headb2:1 headb2:2 headb2:3 headbr:2 helage:1 helage:2 helage:3 heyak:1
    heyak:2 heyak:3 highmo:1 hodrer:2 horn:1 horn:2 horn:3 hsguma:1 hsguma:2 hsguma:3 huang:1 huang:2 huang:3
    humus:2 iana:1 iana:2 ifrit:2 ifrit:3 indigo:1 indigo:2 ines:1 ines:2 ines:3 inside:1 inside:2 irene:1
    irene:2 irene:3 iris:1 iris:2 ironmn:1 ironmn:2 ironmn:3 jaksel:1 jaksel:2 jesca2:1 jesca2:2 jesca2:3
    jesica:1 jesica:2 ju:1 ju:2 judge:1 judge:2 judge:3 kafka:1 kafka:2 kazema:1 kazema:2 kichi:1 kichi:2
    kirara:1 kjera:1 kjera:2 kroos2:1 kroos2:2 kroos:1 laios:1 laios:2 lava2:1 lava2:2 lava:1 leizi2:1
    leizi2:2 leizi2:3 leizi:1 leizi:2 lemuen:1 lemuen:2 lemuen:3 lessng:1 lessng:2 lessng:3 leto:1 leto:2
    liesel:1 liesel:2 lin:1 lin:2 lin:3 lionhd:1 lionhd:2 lisa:1 lisa:2 liskam:2 lmlee:1 lmlee:2 lmlee:3
    logos:1 logos:2 lolxh:1 lolxh:2 lunacu:1 lunacu:2 luton:1 luton:2 makoto:2 malist:1 malist:2 mantic:2
    marcil:2 marcil:3 mcnist:1 mcnist:2 mcnist:3 melnte:1 melnte:2 meteo:1 meteo:2 midn:1 milu:1 milu:2 mint:1
    mint:2 mitm:1 mitm:2 mizuki:1 mizuki:2 mizuki:3 mlynar:1 mlynar:2 mlynar:3 mlyss:3 mm:1 mm:2 moeshd:2
    morgan:1 morgan:2 morphs:1 morphs:2 morphs:3 mortis:2 mostma:1 mostma:2 mostma:3 mudrok:3 narant:1
    narant:2 narant:3 nasti:1 nearl2:1 nearl2:2 nearl2:3 necras:1 necras:2 nian:1 nian:2 nian:3 nightm:2
    nights:1 nights:2 noirc2:1 noirc2:2 nothin:2 oblvns:1 oblvns:2 oblvns:3 odda:1 odda:2 orchd2:1 orchd2:2
    orchd2:3 orchid:1 oxi:1 pallas:1 pallas:2 pallas:3 panda:1 panda:2 pasngr:1 pasngr:2 pasngr:3 peacok:1
    peacok:2 pedro:1 pepe:1 pepe:2 pepe:3 phenxi:1 phenxi:2 phenxi:3 pianst:1 pianst:2 pinecn:1 pinecn:2
    platnm:1 platnm:2 poca:1 poca:2 poca:3 podego:2 popka:1 prove:1 prove:2 provs:1 provs:2 pudd:1 pudd:2
    puzzle:1 puzzle:2 qanik:1 qanik:2 qiubai:1 qiubai:2 quartz:1 quartz:2 radian:1 radian:2 radian:3 ray:1
    ray:2 ray:3 red:1 red:2 rfalcn:2 rmixer:1 rmixer:2 rmixer:3 robrta:1 rockr:1 rockr:2 roland:1
    roland:2 rope:1 rope:2 rosmon:1 rosmon:2 rosmon:3 saga:2 saga:3 savage:1 savage:2 sbell2:1 sbell2:2
    sbell2:3 scave:2 sddrag:1 sddrag:2 serum:1 serum:2 sesa:1 sesa:2 shotst:1 shotst:2 shwaz:1 shwaz:2 shwaz:3
    siege2:1 siege2:2 siege2:3 siege:2 siege:3 skadi:1 skadi:3 skfire:1 skfire:2 skgoat:1 skybx:1 skybx:2
    slbell:1 slchan:1 slchan:2 sleach:3 snhunt:1 snhunt:2 snsant:1 snsant:2 sntlla:1 sntlla:2 sophia:2
    spikes:1 spikes:2 spuria:1 spuria:2 sqrrel:1 sqrrel:2 strong:1 stward:1 surfer:1 surfer:2 surtr:1 surtr:2
    svash2:3 svrash:1 svrash:3 swire2:2 swire2:3 swire:2 swllow:1 swllow:2 tachak:1 tachak:2 takila:1 takila:2
    talr:1 talr:2 tecno:1 tecno:2 texas2:1 texas2:2 texas2:3 texas:2 thorn2:3 thorns:2 thorns:3 thumpy:1
    tiger:1 tinman:1 tippi:1 tippi:2 tmoris:1 tmoris:2 tmslot:1 tmslot:2 tocka:3 toddi:1 toddi:2
    toledo:1 toledo:2 tomimi:1 tomimi:2 totter:1 totter:2 typhon:1 typhon:2 typhon:3 udflow:1 udflow:2 ulpia:1
    utage:2 varkis:1 veen:1 veen:2 veen:3 vigil:1 vigil:3 vigna:1 vigna:2 vodfox:1 vrdant:2 vulpis:1 vulpis:2
    vulpis:3 vvana:1 vvana:2 waaifu:1 waaifu:2 wang:1 wang:2 wang:3 weedy:1 weedy:2 weedy:3 whitew:1 whitew:2
    whitw2:1 whitw2:2 whitw2:3 wildmn:1 wildmn:2 windft:1 windft:2 wintim:1 wintim:2 wisdel:1 wisdel:2
    wisdel:3 wscoot:1 wscoot:2 wyvern:1 yato2:1 yato2:2 yato2:3 yu:2 yu:3 yukari:1 yuki:2 zumama:1 zumama:2
    zuole:1 zuole:2 zuole:3
  `,
};

type Scope = keyof typeof scope;
const bySkill = new Map<string, Scope>();
for (const category of Object.keys(scope) as Scope[]) {
  for (const key of scope[category].trim().split(/\s+/)) {
    if (bySkill.has(key)) throw Error('Duplicate DPS skill scope ' + key);
    bySkill.set(key, category);
  }
}

export function skillScope(id: string, slot: number) {
  return bySkill.get(id.split('_').at(-1) + ':' + slot);
}

// These utility actions need a recipient, a displacement or another event.
// Other utility slots have an independently checked ordinary attack snapshot.
const deferred = new Set(['alanna:1', 'cairn:1', 'forcer:1', 'forcer:2', 'flamtl:1',
  'vodfox:2', 'yukari:2', 'tocka:1', 'tocka:2']);

export function ordinaryAttack(id: string, slot: number) {
  return skillScope(id, slot) === 'utility' && !deferred.has(id.split('_').at(-1) + ':' + slot);
}

export interface LedgerRow {
  id: string;
  skillId: string | null;
  slot: number;
  highest: boolean;
  name: string;
  rank: number;
  skill: string;
  coverage: string;
  action: string | null;
  damage: number;
  allyDamage?: number | null;
  dps: number | null;
  hps: number | null;
  healingPerHeal?: number | null;
  injuryBarrier?: number | null;
  elementalRecovery?: number | null;
  conditionalHeal?: number | null;
  injury: number;
  scope: string;
  expected?: Reference;
  note: string;
}

// Require proof for each primary channel. A secondary ally hit alone cannot
// qualify an enemy attack, and a hybrid must check both damage and recovery.
export function hasReference(category: Scope, expected?: Reference) {
  if (!expected || category === 'utility') return false;
  const damage = !!(expected.dps || expected.damage || expected.injury);
  const recovery = !!(expected.hps || expected.healingPerHeal || expected.injuryBarrier || expected.elementalRecovery);
  if (category === 'friendlyFire') return !!expected.allyDamage;
  if (category === 'hybrid') return damage && recovery;
  return category === 'damage' ? damage : recovery;
}

function outcome(category: Scope, row: LedgerRow) {
  const hasDamage = row.damage > 0 || row.injury > 0;
  const hasRecovery = !!(row.hps || row.healingPerHeal || row.conditionalHeal || row.elementalRecovery);
  if (category === 'utility' && ordinaryAttack(row.id, row.slot)) {
    if (row.allyDamage || row.injury || hasRecovery || row.injuryBarrier) return 'Check scope';
    return row.action && row.damage > 0 && row.dps ? 'Ordinary attacks' : 'Missing ordinary attack';
  }
  if (category === 'utility' || category === 'friendlyFire') {
    if (hasDamage || hasRecovery || row.injuryBarrier) return 'Check scope';
    if (category === 'utility') return row.action || row.allyDamage ? 'Check scope' : 'Utility';
    return row.allyDamage ? 'Ally damage only' : 'Missing ally damage';
  }
  if (!hasRecovery && !hasDamage && row.injuryBarrier) return 'Injury barrier only';
  if (!hasDamage && !hasRecovery) return 'Missing output';
  if (category !== 'recovery' && !hasDamage) return 'Missing damage';
  if (category !== 'damage' && !hasRecovery) return 'Missing recovery';
  return row.coverage === 'reviewed' ? 'Dedicated' : 'Partial';
}

const changed = (old: LedgerRow, row: LedgerRow) =>
  (['damage', 'dps', 'hps', 'injury'] as const).some(k => (old[k] === null) !== (row[k] === null)
    || Math.abs((old[k] ?? 0) - (row[k] ?? 0)) > 1e-5);

export function compareSkills(before: LedgerRow[], now: LedgerRow[]) {
  const selected = before.filter(r => r.slot && ['partial', 'unmodeled'].includes(r.coverage));
  const key = (r: LedgerRow) => r.id + ':' + r.slot + ':' + r.rank;
  const current = new Map(now.map(r => [key(r), r]));
  const rows = selected.filter(r => r.highest);
  if (new Set(rows.map(r => r.id + ':' + r.slot)).size !== rows.length || rows.length !== bySkill.size)
    throw Error('Comparison requires the original 874 unique partial and unmodeled slots');
  if (selected.length !== 8692 || new Set(selected.map(key)).size !== selected.length || current.size !== now.length)
    throw Error('Expected the original 8,692 unique ranks and no duplicate results');
  const counts: Record<string, number> = {};
  const ranks: Record<string, number> = {};
  const delta = { added: 0, changed: 0, addedRanks: 0, changedRanks: 0, dedicatedChecked: 0, matched: selected.length,
    checked: 0, checkedRanks: 0, actionable: 0, actionableRanks: 0 };
  const names = (coverage: string) => coverage === 'reviewed' ? 'dedicated' : coverage;
  const table = [];
  for (const old of selected) {
    const row = current.get(key(old));
    const category = skillScope(old.id, old.slot);
    if (!category || !row || row.skillId !== old.skillId || row.highest !== old.highest)
      throw Error('Missing or changed DPS skill ' + key(old));
    const status = outcome(category, row);
    ranks[status] = (ranks[status] ?? 0) + 1;
    const added = old.coverage === 'unmodeled' && !!row.action;
    const updated = old.coverage === 'partial' && changed(old, row);
    if (added) delta.addedRanks++;
    if (updated) delta.changedRanks++;
    if (category !== 'utility') {
      delta.actionableRanks++;
      if (row.highest) delta.actionable++;
      if (hasReference(category, row.expected)) {
        delta.checkedRanks++;
        if (row.highest) delta.checked++;
        if (status === 'Dedicated') delta.dedicatedChecked++;
      }
    }
    if (!row.highest) continue;
    if (added) delta.added++;
    if (updated) delta.changed++;
    counts[status] = (counts[status] ?? 0) + 1;
    const action = (r: LedgerRow) => r.action && r.damage ? r.damage : null;
    table.push([row.name, 'S' + row.slot, row.skill, category, status, names(old.coverage), names(row.coverage),
      added ? 'Added' : updated ? 'Changed' : '', old.action, row.action, action(old), action(row), old.dps, row.dps, old.hps,
      row.hps, row.healingPerHeal ?? null, row.conditionalHeal ?? null, row.injuryBarrier ?? null, row.elementalRecovery ?? null, row.allyDamage ?? null,
      row.scope, Object.keys(row.expected ?? {}).join(', '), row.note, row.id, row.skillId]);
  }
  return {
    header: 'Operator,Slot,Skill,Scope,Disposition,Prior coverage,Current coverage,Output change,Prior action,Current action,Prior damage,Current damage,Prior DPS,Current DPS,Prior HPS,Current HPS,Current heal per target,Conditional heal,Elemental Injury barrier,Elemental recovery aura,Ally damage per activation,Modeled source,Independent checks,Scope notes,Operator ID,Skill ID',
    table, counts, ranks, delta,
  };
}
