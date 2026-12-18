import type { Character, Level, Reference } from './audit-dps';

// Independent audit of the baseline at max level and trust, P1 without a module.
// Read the pinned numeric tables directly. No compiled rank, displayed English
// percentage, calculator helper or rendered value is an input to these checks.
export function recoveryReference(id: string, op: Character, slot: number, level: Level,
  base: number, characters: Record<string, Character>): Reference | undefined {
  const params = (row: Pick<Level, 'blackboard'>): Record<string, number> =>
    Object.fromEntries(row.blackboard.map(({ key, value }) => [key, value]));
  const stats = (unit: Character) => unit.phases.at(-1)!.attributesKeyFrames.at(-1)!.data;
  const token = (key: string) => stats(characters[key]);
  const talent = (n = 0) => params(op.talents[n].candidates.filter(c => !c.requiredPotentialRank).at(-1)!);
  const trait = () => params(op.trait.candidates.at(-1)!);
  const v = params(level);
  const atk = base * (1 + (v.atk ?? 0));
  const hp = stats(op).maxHp + (op.favorKeyFrames?.at(-1)?.data.maxHp ?? 0);
  const rate = (seconds: number, aspd = 0) => Math.round(seconds * 3000 / (100 + aspd)) / 30;
  const dt = rate(stats(op).baseAttackTime + (v.base_attack_time ?? 0), v.attack_speed);
  const phys = (raw: number) => Math.max(raw - 400, raw * .05);
  const arts = (raw: number) => raw * .8;
  const cast = (healingPerHeal: number) => ({ healingPerHeal });
  const heal = (amount: number, seconds = dt, regen = 0) => ({ ...cast(amount), hps: amount / seconds + regen });
  const strike = (damage: number, seconds = dt) => ({ damage, dps: damage / seconds });
  const allyHp = 3000;
  switch (id + ':' + slot) {
    // Ordinary state of the curated profiles. No cleanse, low-cost ally
    // or extra faction bonus. Eyja's five pulses can all reach one ally.
    case 'agoat2:1': case 'agoat2:3': {
      const mist = talent();
      const amount = slot === 3 ? 5 * atk * v['attack@heal_scale'] : atk;
      return { ...heal(amount, dt, atk * mist.heal_scale * mist.max_stack_cnt),
        elementalRecovery: atk * (v['agoat2_s_1[aura].ep_heal_ratio'] ?? 0) };
    }
    case 'agoat2:2': return { ...cast(atk), injuryBarrier: atk * v['agoat2_s_2[shield].atk_scale'] };
    case 'haruka:1': case 'haruka:2': case 'haruka:3': return heal(atk * trait().heal_scale);
    case 'lumen:3': case 'plosis:1': case 'plosis:2': case 'susuro:1': case 'susuro:2': return heal(atk);
    case 'flower:1': case 'flower:2': return heal(atk, dt, atk * talent().atk_to_hp_recovery_ratio);
    case 'skadi2:1': case 'skadi2:2':
      return { hps: base * (1 + talent(1)['skadi2_t_2[atk][1].atk']) * v['attack@atk_to_hp_recovery_ratio'] };
    case 'monstr:2': {
      const amount = base * (1 + talent().atk);
      const interval = rate(stats(op).baseAttackTime, talent(1).attack_speed * v.talent_scale);
      return { ...cast(amount), hps: 2 * amount / interval };
    }

    // Discrete recovery and barriers.
    case 'tanya:1': return { elementalRecovery: v.ep_heal };
    case 'philae:1': return { injuryBarrier: v.shield_value };
    case 'chnut:1': case 'cgbird:2': case 'shining:2': case 'tuye:1': case 'glider:1': return cast(base);
    case 'bldsk:1': return cast(base + allyHp * v.hp_ratio);
    case 'mberry:1': case 'flwr2:1': case 'reckpr:1': case 'xingzh:1': return cast(base * v.heal_scale);
    case 'pedro:2': return cast(base * v.atk_scale);
    case 'swire2:1': return cast(base * v['attack@heal_scale']);
    case 'sidero:1': return cast(hp * v.heal_scale);
    case 'gyuki:1': return cast(hp * (1 + talent().max_hp) * v.heal_scale);
    case 'sensi:1': return cast(base * v.heal_scale * talent().heal_scale);
    case 'sensi:2': return { ...cast(base * v.heal_scale * talent().heal_scale), hps: base * v.tick_heal_scale };
    case 'turdus:2': return { ...cast(base), hps: base * v['turdus_s2[continues_heal].heal_scale'] };

    // One eligible ally. Only the first jump of a chain or group is counted.
    case 'harold:2': case 'kalts2:1': case 'kalts2:3': case 'nowell:1':
    case 'peper:2': case 'papyrs:2': case 'reckpr:2': case 'tuye:2': case 'turdus:1':
    case 'bldsk:2': return heal(atk);
    case 'ceylon:2': return heal(atk + base * talent()['ceylon_t_1[common].atk']);
    case 'chnut:2': return heal(base * v['attack@heal_continuously_scale']);
    case 'flwr2:2': case 'ncdeer:1': case 'ncdeer:2': case 'quercu:1': case 'quercu:2':
    case 'slent2:1': case 'slent2:2': case 'slent2:3': case 'tknogi:1': return heal(atk * trait().heal_scale);
    case 'xingzh:2': return heal(base * trait().heal_scale, dt, base * v['attack@xingzh_s_2[heal].atk_to_hp_recovery_ratio']);
    case 'mberry:2': return heal(base, rate(stats(op).baseAttackTime * v.base_attack_time));
    case 'finlpp:2': case 'taraxa:1':
      return heal(base * v['attack@heal_scale'], rate(stats(op).baseAttackTime * (v['attack@base_attack_time'] ?? v.base_attack_time)));
    case 'taraxa:2': return heal(base * (1 + v['attack@atk']) * v['attack@heal_scale']);
    case 'whispr:1': return { ...cast(base * v.heal_scale), hps: base * talent().atk_to_hp_recovery_ratio };
    case 'whispr:2': return heal(base, rate(stats(op).baseAttackTime * (1 + v.base_attack_time)), base * talent().atk_to_hp_recovery_ratio * v.talent_scale);
    case 'shu:2': return heal(atk, dt, talent().hp_recovery_per_sec * v.extra_extend_scale);
    case 'shu:3': return { ...heal(atk, dt, talent().hp_recovery_per_sec), ...strike(phys(atk)) };

    // Auras and independent pulses. Bard Inspiration affects the team.
    case 'zebra:1': return { hps: v.hp_recovery_per_sec };
    case 'ccheal:1': case 'ccheal:2': case 'nowell:2': return { hps: base * v.heal_scale / v.interval };
    case 'lumen:1': return { hps: base * v['aura.heal_scale'] / v['aura.interval'] };
    case 'heidi:1': case 'heidi:2': case 'cetsyr:1': case 'cetsyr:3': case 'sora:1': case 'tknogi:2':
    case 'lisa:3': return { hps: base * v['attack@atk_to_hp_recovery_ratio'] };
    case 'sora:2': return { hps: base * trait()['attack@atk_to_hp_recovery_ratio'] };
    case 'dolris:1': return { hps: base * trait().atk_to_hp_recovery_ratio };
    case 'sleach:2': return { hps: base * v.atk_to_hp_recovery_ratio };
    case 'wanqin:2': case 'jcinta:2': return heal(base * v['attack@heal_scale'], 1);
    case 'nothin:1': case 'utage:1': return { hps: hp * v.hp_recovery_per_sec_by_max_hp_ratio };
    case 'thorn2:1': return { hps: base * (1 + talent().atk) * v.hp_recovery_per_sec_ratio };
    case 'thorn2:2': {
      const raw = base * (1 + talent().atk);
      return { ...strike(arts(raw * v.atk_scale), 1), hps: raw * v.hp_recovery_per_sec_ratio_chr };
    }
    case 'tinman:2': return { ...strike(arts(base * v.atk_scale), 1), hps: base * v.hp_recovery_per_sec_ratio };

    // Incantation Medics and alternating damage and recovery modes.
    case 'amiya3:1': case 'amiya3:2': {
      const dmg = slot === 1 ? arts(base) : atk;
      const amount = dmg * trait().scale + base * (v.heal_scale ?? 0);
      return { ...strike(dmg), ...heal(amount, dt, allyHp * talent().hp_recovery_per_sec_by_max_hp_ratio) };
    }
    case 'hbisc2:2': case 'renatu:1': case 'renatu:2': case 'vendla:2': {
      const dmg = arts(atk * (slot === 1 || id === 'hbisc2' ? v.atk_scale : 1)) * (id === 'hbisc2' ? talent().damage_scale : 1);
      const amount = dmg * trait().scale;
      const tick = id === 'hbisc2' ? 1 : dt;
      return slot === 1 ? { damage: dmg, ...cast(amount) } : { ...strike(dmg, tick), ...heal(amount, tick) };
    }
    case 'makoto:1': case 'makoto:3': {
      const formAtk = base * (1 + talent().atk);
      const raw = formAtk * v['attack@atk_scale'];
      const amount = formAtk * v['attack@heal_scale'];
      const seconds = rate(stats(op).baseAttackTime + talent().base_attack_time, v['talent@attack_speed']);
      return slot === 1 ? { ...strike(arts(raw), seconds), ...cast(amount) }
        : { ...strike(Math.max(phys(raw), arts(raw)), seconds), ...heal(amount, v['attack@interval']) };
    }
    case 'marcil:1': return { ...strike(arts(atk)), ...heal(atk) };
    case 'monstr:3': case 'kalts2:2': case 'folnic:2': {
      const dmg = atk * (v['attack@atk_scale'] ?? 1);
      return { ...strike(id === 'folnic' ? arts(dmg) : dmg), ...heal(atk * v['attack@heal_scale']) };
    }
    case 'dolris:2': return { ...strike(arts(base * v['attack@atk_scale']), v.interval), ...heal(base * v['attack@heal_scale'], v.interval) };
    case 'cetsyr:2': return { damage: base * v.atk_scale, hps: base * trait()['attack@atk_to_hp_recovery_ratio'] };
    case 'nightm:1': return { ...strike(arts(base)), ...heal(arts(base) * v['attack@heal_scale']) };
    case 'blemsh:1': return { damage: phys(base * v.atk_scale), ...cast(base * v.heal_scale) };
    case 'blemsh:2': return { ...strike(phys(atk)), hps: atk * v['attack@atk_to_hp_recovery_ratio'] };
    case 'blemsh:3': return { ...strike(phys(atk) + arts(atk * v['attack@blemsh_s_3_extra_dmg[magic].atk_scale'])), ...heal(atk * v.heal_scale) };

    // Self recovery from damage, max HP, or a distinct trigger.
    case 'highmo:2': return { ...strike(phys(atk)), ...cast(hp * v.hp_ratio) };
    case 'ascln:3': return { ...strike(phys(atk), rate(stats(op).baseAttackTime + v.base_attack_time, talent(1).attack_speed)), ...cast(hp * v['attack@hp_ratio']) };
    case 'flameb:1': case 'mudrok:2': case 'hodrer:1':
      return { damage: phys(base * v.atk_scale * (id === 'hodrer' ? talent().atk_scale_2 : 1)), ...cast(hp * v.hp_ratio) };
    case 'humus:1': return { damage: phys(base * v.atk_scale), ...cast(v.value) };
    case 'gvial2:1': case 'strong:2': case 'tiger:2': {
      const damage = id === 'tiger' ? arts(atk) : phys(atk + (id === 'gvial2' ? base * talent().atk : 0));
      return { ...strike(damage), ...heal(damage * (v.scale ?? v.heal_scale) * (id === 'gvial2' ? talent(1).heal_scale_1 : 1)) };
    }
    case 'oxi:2': {
      const damage = arts(base * v.retaliate_atk_scale);
      return { damage, injury: damage * talent().ep_damage_ratio, ...cast(damage * v.heal_ratio) };
    }
    case 'hsgma2:2': return {
      ...strike(3 * arts(base * v['attack@atk_scale'])),
      ...heal(arts(base * v.shield_atk_scale) * v.heal_ratio, v.interval),
    };
    case 'excu2:3': return { ...strike(phys(atk) * (1 + talent().prob)), ...heal(trait().value * v.trait_ratio) };
    case 'rdoc:1': {
      const raw = base * trait().atk_scale;
      return { ...strike(Math.max(raw * .05, raw - 400 + talent().def_penetrate_fixed)), ...cast(base * v.heal_scale) };
    }
    case 'hpsts:1': return { ...strike(phys(base)), hps: hp * (v.hp_recovery_per_sec_by_max_hp_ratio + talent().hp_recovery_per_sec_by_max_hp_ratio) };
    case 'hpsts:2': return { ...strike(phys(atk)), ...heal(hp * v.hp_ratio, dt, hp * talent().hp_recovery_per_sec_by_max_hp_ratio) };
    case 'varkis:2': return { ...strike(phys(base * v['attack@s2_atk_scale'])), ...heal(hp * v['attack@hp_ratio']) };
    case 'ulpia:2': return { ...strike(phys(atk)), ...cast(talent().value1 * v.talent_scale) };
    case 'yak:1': return { ...strike(phys(base)), hps: v.hp_recovery_per_sec };
    case 'svrash:2': return { ...strike(phys(base * (1 + talent().atk))), hps: hp * v.hp_recovery_per_sec_by_max_hp_ratio };
    case 'kirara:2': return { ...strike(arts(base * v['attack@atk_scale']), v['attack@duration']), hps: hp * talent().hp_recovery_per_sec_by_max_hp_ratio * v.talent_scale };
    case 'makiri:2': return { ...strike(phys(base * (1 + v['makiri_s_2[passive].atk']))),
      hps: hp * v['makiri_s_2[passive].hp_recovery_per_sec_by_max_hp_ratio'] };
    case 'f12yin:2': return { ...strike(phys(atk) * (1 - talent().prob) + phys(atk * talent().atk_scale) * talent().prob),
      hps: hp * v.hp_recovery_per_sec_by_max_hp_ratio };
    case 'sidero:2': return { ...strike(arts(atk)), hps: hp * v.hp_recovery_per_sec_by_max_hp_ratio };

    // The summoned actor has independent stats. One recipient and one token
    // are assumed even where more may be present.
    case 'bstalk:1': return cast(token('token_10014_bstalk_crab').maxHp);
    case 'silent:2': {
      const drone = token('token_10000_silent_healrb');
      return heal(drone.atk, drone.baseAttackTime);
    }
    case 'blkngt:1': {
      const pet = token('token_10021_blkngt_hypnos');
      return { ...strike(phys(pet.atk * (1 + v['blkngt_hypnos_s_1[rage].atk'])),
        rate(pet.baseAttackTime, 100 * v['blkngt_hypnos_s_1[rage].attack_speed'])),
        hps: pet.maxHp * v.hp_recovery_per_sec_by_max_hp_ratio };
    }
    case 'kalts:1': case 'kalts:2': case 'kalts:3': {
      const monster = token('token_10002_kalts_mon3tr');
      if (slot === 1) return { ...strike(phys(monster.atk), monster.baseAttackTime), ...heal(base) };
      // Average the decaying S3 bonus over swings at t=0, 2, ... before expiry.
      const count = Math.ceil(level.duration / monster.baseAttackTime);
      const decay = 1 - (count - 1) * monster.baseAttackTime / (2 * level.duration);
      const damage = slot === 2 ? phys(monster.atk * (1 + v['attack@atk'])) : monster.atk * (1 + v['attack@atk'] * decay);
      return { ...strike(damage, monster.baseAttackTime), ...heal(base) };
    }
    case 'vigil:2': {
      const wolf = token('token_10028_vigil_wolf');
      const first = wolf.atk * v['vigil_wolf_s_2.atk_scale'];
      return { damage: Math.max(first * .05, first - 400 + talent(1).def_penetrate_fixed) + phys(wolf.atk),
        ...cast(wolf.maxHp * v['vigil_wolf_s_2.hp_ratio']) };
    }
    case 'necras:3': return { damage: arts(base * v['attack@atk_scale']) * v['attack@necras_s_3[attack_cnt].max_stack_cnt'],
      ...cast(token('token_10043_necras_skeltn').maxHp * (1 + talent(3).max_hp) * v['attack@hp_ratio']) };
    case 'mlyss:2': return { ...strike(phys(atk)), hps: allyHp * v.hp_recovery_per_sec_by_max_hp_ratio };
    case 'nasti:2': return cast(1);
    case 'nasti:3': {
      // One engineer during the skill, platform before the level 5/6 HP upgrades.
      const device = characters.token_10061_nasti_nstbld;
      const active = params(device.talents[0].candidates.at(-1)!)['nasti_nstbld_m2[heal_m456].hp_ratio'];
      return { ...strike(phys(atk)), hps: stats(device).maxHp * active };
    }
  }
}
