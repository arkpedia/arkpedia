import equipment from '../../config/dps-modules.json';
import type { Build, Profile } from './calculator';

type Fields = Record<string, number>;
type Stage = {
  groups: { slot: string; variants: { p: number; v: Fields }[] }[];
  tokenStats?: Record<string, Fields>;
};
// The generated stat maps contain only the fields supplied by each stage.
const tables = equipment as Record<string, Stage[]>;

export function moduleCode(b: Build, module: Profile['module'] | undefined) {
  const code = module?.name.replace('Δ', 'D');
  return code && tables[b.operator + ':' + code] ? code : undefined;
}

// Resolve only the selected promotion, stage and potential. Keep every
// matching group in table order as well as its effective per-slot values.
export function moduleData(b: Build) {
  if (!b.stage || b.elite !== 2) return;
  const mod = b.thirdModule ? b.character.thirdModule : b.alternateModule ? b.character.alternateModule : b.character.module;
  const code = moduleCode(b, mod);
  if (!code || !mod || b.level < mod.level) return;
  const stage = tables[b.operator + ':' + code]?.[b.stage - 1];
  if (!stage) return;
  const parts: Record<string, Fields> = {};
  const groups: { slot: string; values: Fields }[] = [];
  for (const group of stage.groups) {
    const variant = group.variants.findLast(c => c.p <= b.potential);
    if (!variant) continue;
    groups.push({ slot: group.slot, values: variant.v });
    Object.assign(parts[group.slot] ??= {}, variant.v);
  }
  const { trait = {}, token = {}, '-1': extra = {}, ...talents } = parts;
  return { code, groups, trait, token, extra, talents, tokenStats: stage.tokenStats };
}

export type Gear = NonNullable<ReturnType<typeof moduleData>>;
