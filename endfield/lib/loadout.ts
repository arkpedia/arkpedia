import { createBuild, gearSlots, promotionStage, type Build } from './build';
import type { OperatorBuildProps } from './pageData';

// Use stable game IDs, not array positions in today's catalogue. Empty fields reset independently.
export const emptyQuery = { operator: '', level: '', potential: '', nodes: '', skills: '', weapon: '', gear: '', essence: '', piece: '' };
const bound = (text: string, min: number, max: number, fallback: number) => {
  const n = Number(text);
  return text && Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function knownPotential({ potentials }: OperatorBuildProps['data']['operators'][string]) {
  const unknown = potentials.findIndex(p => p.name === '???');
  return unknown < 0 ? potentials.length : unknown;
}

export function readLoadout({ operators, weapons, data }: OperatorBuildProps, query: typeof emptyQuery): Build {
  const operator = operators.find(op => op.id === query.operator) || operators[0];
  const result = createBuild(operator.id);
  result.level = bound(query.level, 1, 90, result.level);
  result.potential = bound(query.potential, 0, knownPotential(data.operators[operator.id]), result.potential);
  result.nodes = bound(query.nodes, 0, promotionStage(result.level), result.nodes);
  const skills = query.skills.split(',', operator.skills.length);
  result.skillRanks = operator.skills.map((skill, i) => bound(skills[i], 1, skill.ranks.length || 1, 1));
  const [weaponId, level, potential] = query.weapon.split('~', 3);
  const weapon = weapons.find(w => w.id === weaponId && w.type === operator.type);
  if (weapon) {
    result.weapon = weaponId;
    result.weaponLevel = bound(level, 1, weapon.maxLevel, weapon.maxLevel);
    result.weaponPotential = bound(potential, 0, 5, result.weaponPotential);
    query.essence.split(',', 3).forEach((row, i) => {
      const [id, rank] = row.split('~', 2);
      if (data.essences.some(e => e.id === id && e.slot === i)) result.essence[i] = { id, etching: bound(rank, 1, i === 2 ? 3 : 6, 1) };
    });
  }
  const gear = query.gear.split(',', 4);
  if (query.piece) {
    const item = data.gear.find(g => g.id === query.piece.split('~', 1)[0]);
    if (item) gear[gearSlots.findIndex(slot => slot === item.type)] = query.piece;
  }
  gear.forEach((row, i) => {
    const [id, ...ranks] = row.split('~', 4);
    const piece = data.gear.find(g => g.id === id && g.type === gearSlots[i]);
    if (piece) result.gear[i] = { id, artifice: piece.stats.map((line, j) => bound(ranks[j], 0, line.values.length - 1, 0)) };
  });
  return result;
}

export function writeLoadout(build: Build) {
  const packed = (rows: string[]) => rows.join(',').replace(/,+$/, '');
  return {
    operator: build.operator, level: String(build.level), potential: String(build.potential), nodes: String(build.nodes), piece: '',
    skills: build.skillRanks.some(rank => rank !== 1) ? build.skillRanks.join(',') : '',
    weapon: build.weapon ? [build.weapon, build.weaponLevel, build.weaponPotential].join('~') : '',
    gear: packed(build.gear.map(piece => piece.id ? [piece.id, ...piece.artifice].join('~') : '')),
    essence: packed(build.essence.map(line => line.id ? [line.id, line.etching].join('~') : '')),
  };
}
