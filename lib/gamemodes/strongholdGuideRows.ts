import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import type { StrongholdGuideProps } from './strongholdPage';

type Guide = StrongholdGuideProps['data'];
const fields = ['operators', 'items', 'strategies', 'bountyDecisions', 'tacticalDecisions', 'bosses'] as const;
const stars = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
const portrait = (operator: string, tier: number) => `/${stars[tier]}-star-icons/${operator} - Base.webp`;
const enemyIcon = (name: string) => `/enemies-icons/${name}.webp`;
const enemySlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

// The printed text is searchable. Keep decimal places, leading zeroes and
// repeated numbers, and leave even a one-character change in wording literal.
const number = /\d+(?:\.\d+)?/g;
function substitute(base: string, values: string[]) {
  let index = 0;
  return base.replace(number, () => values[index++]);
}

function changedNumbers(base: string | null, advanced: string | null) {
  if (typeof base !== 'string' || typeof advanced !== 'string') return;
  const values = advanced.match(number);
  if (values && base.match(number)?.length === values.length && substitute(base, values) === advanced) return values;
}

interface Enemy {
  name: string;
  icon?: string | null | 0;
  slug?: string | null | 0;
}

function referenceEnemy<T extends Enemy>(row: T) {
  return {
    ...row,
    ...(row.slug === enemySlug(row.name) ? { slug: 0 as const } : {}),
    ...(row.icon === enemyIcon(row.name) ? { icon: 0 as const } : {}),
  };
}

function restoreEnemy<T extends Enemy>(row: T) {
  return {
    ...row,
    ...(row.slug === 0 ? { slug: enemySlug(row.name) } : {}),
    ...(row.icon === 0 ? { icon: enemyIcon(row.name) } : {}),
  };
}

/** A decision's display name, handbook target and icon can all disagree.
 * Use the handbook name only for fields it reproduces exactly. */
function referenceRows(data: Guide) {
  return {
    ...data,
    __guideRefs: 1 as const,
    operators: data.operators.map(row => {
      const tier = stars.findIndex((_, i) => i > 0 && row.icon === portrait(row.operator, i));
      const values = changedNumbers(row.base_attribute, row.promoted_attribute);
      return { ...row, ...(tier > 0 ? { icon: tier } : {}), ...(values ? { promoted_attribute: values } : {}) };
    }),
    items: data.items.map(row => {
      const values = changedNumbers(row.base_effect, row.advanced_effect);
      return values ? { ...row, advanced_effect: values } : row;
    }),
    enemyGroups: data.enemyGroups.map(group =>
      packPageProps({ ...group, enemies: group.enemies.map(referenceEnemy) }, ['enemies'])),
    bosses: data.bosses.map(referenceEnemy),
    bountyDecisions: data.bountyDecisions.map(row => {
      const target = row.handbookEnemy;
      if (!target) return row;
      return {
        ...row, handbookEnemy: referenceEnemy(target),
        ...(row.icon === enemyIcon(target.name) ? { icon: 0 as const } : {}),
        ...(row.enemy === target.name ? { enemy: 0 as const } : {}),
      };
    }),
  };
}
type ReferencedGuide = ReturnType<typeof referenceRows>;

function hasGuideRefs(rows: Guide | ReferencedGuide): rows is ReferencedGuide {
  return '__guideRefs' in rows && rows.__guideRefs === 1;
}

function validEnemy(row: Enemy) {
  return typeof row?.name === 'string' && row.icon !== 0 && row.slug !== 0;
}

/** Older and irregular seasons can still use the original row transport.
 * Reject marker collisions before creating any references. */
export function packGuideRows(data: Guide): Guide | PackedPage {
  if (!('__guideRefs' in data) && Array.isArray(data.operators) && data.operators.length >= 10
    && data.operators.every(row => typeof row?.operator === 'string' && typeof row.icon !== 'number' && !Array.isArray(row.promoted_attribute))
    && Array.isArray(data.items) && data.items.every(row => row && !Array.isArray(row.advanced_effect))
    && Array.isArray(data.bosses) && data.bosses.every(validEnemy)
    && Array.isArray(data.bountyDecisions) && data.bountyDecisions.every(row => row && typeof row.icon !== 'number'
      && typeof row.enemy !== 'number' && (!row.handbookEnemy || validEnemy(row.handbookEnemy)))
    && Array.isArray(data.enemyGroups) && data.enemyGroups.every(group =>
      Array.isArray(group?.enemies) && !('__rowFields' in group) && group.enemies.every(validEnemy))) {
    const packed = packPageProps(referenceRows(data), fields);
    if ('__rowFields' in packed) return packed;
  }
  return packPageProps(data, fields);
}

export function restoreGuideRows(source: Guide | PackedPage): Guide {
  const rows = unpackPageProps<Guide | ReferencedGuide>(source);
  if (!hasGuideRefs(rows)) return rows;
  const { __guideRefs, ...data } = rows;
  // Short lists and nested handbook entries may still belong to the router.
  // Copy changed records so restoring a cached page twice gives the same result.
  return {
    ...data,
    operators: data.operators.map(row => ({
      ...row,
      ...(typeof row.icon === 'number' ? { icon: portrait(row.operator, row.icon) } : {}),
      ...(Array.isArray(row.promoted_attribute) ? { promoted_attribute: substitute(row.base_attribute, row.promoted_attribute) } : {}),
    })),
    items: data.items.map(row => Array.isArray(row.advanced_effect)
      ? { ...row, advanced_effect: substitute(row.base_effect!, row.advanced_effect) } : row),
    enemyGroups: data.enemyGroups.map(raw => {
      const group = unpackPageProps(raw);
      return { ...group, enemies: group.enemies.map(restoreEnemy) };
    }),
    bosses: data.bosses.map(restoreEnemy),
    bountyDecisions: data.bountyDecisions.map(row => {
      const target = row.handbookEnemy;
      if (!target) return row;
      return {
        ...row, handbookEnemy: restoreEnemy(target),
        ...(row.icon === 0 ? { icon: enemyIcon(target.name) } : {}),
        ...(row.enemy === 0 ? { enemy: target.name } : {}),
      };
    }),
  } as Guide;
}
