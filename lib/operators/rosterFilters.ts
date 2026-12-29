/** Old single-value links remain valid; empty means no restriction. */
export function filterValues(raw: string): string[] {
  // A comma followed by a space belongs to a label such as IS, RA, Main Story.
  return typeof raw === 'string' ? [...new Set(raw.split(/,(?! )/).filter(value => value && value !== 'all'))] : [];
}
export function toggleFilter(raw: string, value: string): string {
  const values = filterValues(raw);
  return (values.includes(value) ? values.filter(item => item !== value) : [...values, value]).join(',') || 'all';
}

export const MODULE_FILTERS = ['any', 'x', 'y', 'delta', 'is', 'ra'] as const;
type ModuleFilter = typeof MODULE_FILTERS[number];
export type RosterModuleType = Exclude<ModuleFilter, 'any'>;

/** The badge code precedes the translated name. ISW and RA share α with SO badges. */
export function rosterModuleType(name: string): RosterModuleType | undefined {
  if (/^ISW[- ]/.test(name)) return 'is';
  if (/^RA[- ]/.test(name)) return 'ra';
  const suffix = name.split(':', 1)[0].trim().split('-').at(-1);
  if (suffix === 'X') return 'x';
  if (suffix === 'Y') return 'y';
  if (suffix === 'Δ' || suffix === 'D') return 'delta';
}

/** The most recent choice switches between any upgrade and specific module types. */
export function moduleFilterValues(input: string[]): ModuleFilter[] {
  const values = input.filter((value): value is ModuleFilter => MODULE_FILTERS.some(key => key === value));
  return values.at(-1) === 'any' ? ['any'] : values.filter(value => value !== 'any');
}
