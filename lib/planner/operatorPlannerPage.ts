import { packPageProps, unpackPageProps } from '@/lib/content/pageRows';
import { getOperatorPortraitPath } from '@/lib/operators/operatorIcon';
import type { PlannerOperatorSummary } from '@/lib/operators/operatorTypes';
import type { Formula } from './craft';

type PlannerTables = Record<string, unknown> & { 'base-formulas'?: Record<string, Formula> };

export interface OperatorPlannerProps {
  /** Every plannable operator, released or not, each with its release marker. */
  operators: (PlannerOperatorSummary & {
    /** Older releases omit this flag and resolve it from the shipped art index. */
    hasEliteArt?: boolean;
  })[];
  /** The request's clock (contentPageClock): who is released follows from it. */
  now: number;
  __contentTables?: PlannerTables;
}

type PlannerWire = OperatorPlannerProps & { __baseArt: true };

export function plannerBaseArt(op: Pick<PlannerOperatorSummary, 'name' | 'rarity'>) {
  return getOperatorPortraitPath(op, 'skins');
}

export function plannerEliteArt(op: Pick<PlannerOperatorSummary, 'name' | 'rarity'>) {
  return plannerBaseArt(op).replace(/Base\.webp$/, 'Elite%202.webp');
}

/** Use the rarity and name already on each row. A fallback icon, an override
 * or a row from before art was added must survive exactly as published. */
export function packOperatorPlanner(props: OperatorPlannerProps) {
  if (!Array.isArray(props.operators) || props.operators.some(op => !op || op.art === '' || typeof op.name !== 'string')) return props;
  const wire: PlannerWire = {
    ...props, __baseArt: true,
    operators: props.operators.map(op => typeof op.art === 'string' && op.art.includes('-star-skins/')
      && op.name.isWellFormed() && op.art === plannerBaseArt(op)
      ? { ...op, art: '' } : op),
    ...(props.__contentTables && { __contentTables: packPageProps(props.__contentTables, ['base-formulas']) }),
  };
  const packed = packPageProps(wire, ['operators']);
  return '__rowFields' in packed && packed.__rowFields.includes('operators') ? packed : props;
}

export function restoreOperatorPlanner(props: OperatorPlannerProps | PlannerWire): OperatorPlannerProps {
  if (!('__baseArt' in props)) return props;
  const { __baseArt, ...page } = props;
  // Only packed rosters carry the marker. These rows were just allocated by
  // unpackPageProps, so filling them does not mutate the navigation cache.
  for (const op of page.operators) if (op.art === '') op.art = plannerBaseArt(op);
  return page.__contentTables
    ? { ...page, __contentTables: unpackPageProps<PlannerTables>(page.__contentTables) }
    : page;
}
