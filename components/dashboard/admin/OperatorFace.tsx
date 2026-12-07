import { useMemo } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { SearchableOperatorRecord } from '@/lib/operators/operatorSearch';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import styles from './AdminKit.module.css';

/**
 * Operator records by name, from the catalogue the site's search already loads. Admin
 * views hold operator names (a video placement, an outfit's owner) and no rarity, and
 * a face's file sits in its rarity's folder, so the face is looked up here.
 */
export function useOperatorFaces(): ReadonlyMap<string, SearchableOperatorRecord> {
  const { operators } = useOperatorSearchCatalogue(true);
  return useMemo(() => new Map(operators.map(operator => [operator.name, operator])), [operators]);
}

/** A face at `size`, or a quiet block of the same size while the catalogue loads or when
 *  the name is not an operator the catalogue knows. The neighbouring text names it. */
export function OperatorFace({ record, size }: { record: SearchableOperatorRecord | undefined; size: number }) {
  if (!record) return <span className={styles.faceEmpty} style={{ width: size, height: size }} aria-hidden="true" />;
  return <span className={`${styles.face} tier-${record.rarity ?? 1}`} style={{ width: size }}>
    <ContentImg src={getOperatorIconPath(record)} width={size} height={size} alt="" />
  </span>;
}
