import { GROUPS, LOOSE } from './navLinks';

export interface NavigationLayout {
  groups: { id: string; label: string }[];
  items: { href: string; label: string; group: string }[];
}

export interface NavigationSettings {
  layout: NavigationLayout;
  revision: number;
}

export const defaultNavigation: NavigationLayout = {
  groups: GROUPS.map(({ id, label }) => ({ id, label })),
  items: [...GROUPS.flatMap(group => group.items.map(item => ({ ...item, group: group.id }))),
    ...LOOSE.map(item => ({ ...item, group: 'loose' }))]
    .filter(item => item.href !== '/intro').map(({ href, label, group }) => ({ href, label, group })),
};

const groupIds = new Set(defaultNavigation.groups.map(group => group.id));
const links = new Map(defaultNavigation.items.map(item => [item.href, item]));
const label = (value: unknown, max: number) => typeof value === 'string' && value === value.trim()
  && value.length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);

export function validNavigation(value: unknown): value is NavigationSettings {
  if (!value || typeof value !== 'object') return false;
  const { layout, revision } = value as NavigationSettings;
  if (!Number.isSafeInteger(revision) || revision < 0 || !Array.isArray(layout?.groups) || !Array.isArray(layout.items)
      || layout.groups.length > groupIds.size || layout.items.length > links.size) return false;
  return layout.groups.every(group => group && groupIds.has(group.id) && label(group.label, 20))
    && new Set(layout.groups.map(group => group.id)).size === layout.groups.length
    && new Set(layout.groups.map(group => group.label.toLowerCase())).size === layout.groups.length
    && layout.items.every(item => item && links.has(item.href)
      && (groupIds.has(item.group) || item.group === 'loose' && links.get(item.href)?.group === 'loose') && label(item.label, 52))
    && new Set(layout.items.map(item => item.href)).size === layout.items.length;
}

function withDefaults<T>(saved: readonly T[], defaults: readonly T[], key: (value: T) => string): T[] {
  const known = new Set(defaults.map(key));
  const kept = saved.filter(value => known.has(key(value)));
  const configured = new Set(kept.map(key));
  return [...kept, ...defaults.filter(value => !configured.has(key(value)))];
}

export function completeNavigation(layout: NavigationLayout): NavigationLayout {
  return {
    groups: withDefaults(layout.groups, defaultNavigation.groups, group => group.id),
    items: withDefaults(layout.items, defaultNavigation.items, item => item.href),
  };
}

export function resolveNavigation(layout?: NavigationLayout) {
  if (!layout) return { groups: GROUPS, loose: LOOSE };
  const current = completeNavigation(layout);
  const destinations = new Map([...GROUPS.flatMap(group => group.items), ...LOOSE].map(item => [item.href, item]));
  const inGroup = (id: string) => current.items.filter(item => item.group === id).map(({ href, label }) => ({ ...destinations.get(href)!, label }));
  const groups = current.groups.map(({ id, label }) => {
    const group = GROUPS.find(menu => menu.id === id)!;
    return { ...group, label, items: [...inGroup(id), ...group.items.filter(item => !links.has(item.href))] };
  });
  return { groups, loose: inGroup('loose') };
}
