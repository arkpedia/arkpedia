import { readShippedFile } from '@/lib/content/shippedTable';
import type { TechniqueGroup } from '@/lib/techniques/buildTechniqueGroups';
import type { TemporaryOperator } from './temporaryOperators';
import type { Operator } from './operatorTypes';

// An app deploy first serves the previous compiler's content. Until the next
// export, the Worker uses the same data its search indexes were built from.
// Only these reference forms and one technique are needed, not the full roster.
export interface OperatorDirectory {
  records: TemporaryOperator[];
  related: Pick<Operator, 'name' | 'branch' | 'rarity' | 'portraitPending'>[];
  passive: TechniqueGroup | null;
}

export const DIRECTORY_PATH = '_tables/operator-directory.json';

export function shippedOperatorDirectory() {
  return readShippedFile<OperatorDirectory>('public/' + DIRECTORY_PATH, DIRECTORY_PATH);
}
