import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { TierCatalogue } from './catalogue';
import { packMakerCatalogue, restoreMakerCatalogue, type MakerCatalogue } from './makerCatalogue';

type MakerProps = { catalogue: TierCatalogue };
type MakerWire = { catalogue: PackedPage; __makerRows: true } | { catalogue: MakerCatalogue; __makerRows: 2 };
type Enemy = NonNullable<TierCatalogue['enemies']>[number];
type MakerRows = Omit<TierCatalogue, 'enemies'> & { enemies?: (Enemy | string)[] };

const slug = (name: string) => name.match(/[a-zA-Z0-9]+/g)?.join('_').toLowerCase() ?? '';

/** Both editions need both games to resolve saved boards, shared links and quiz solutions. */
export function encodeMakerProps(props: MakerProps): MakerProps | MakerWire {
  const catalogue = props.catalogue;
  if (!Array.isArray(catalogue?.operators) || '__rowFields' in catalogue ||
      catalogue.operators.some(op => !op || op.icon === '' || (op.icon !== null && typeof op.icon !== 'string')) ||
      (catalogue.enemies !== undefined && (!Array.isArray(catalogue.enemies) || !catalogue.enemies.every(Array.isArray)))) {
    return props;
  }
  const compact = packMakerCatalogue(catalogue);
  if (compact) return { ...props, catalogue: compact, __makerRows: 2 };

  const rows: MakerRows = {
    ...catalogue,
    operators: catalogue.operators.map(op =>
      op.icon && typeof op.name === 'string' && op.name.isWellFormed() && op.icon === getOperatorIconPath(op)
        ? { ...op, icon: '' } : op),
  };
  if (catalogue.enemies) rows.enemies = catalogue.enemies.map(enemy => {
    const [id, name] = enemy;
    // A disambiguated ID or an explicit third-slot icon always wins.
    return enemy.length === 2 && id && typeof name === 'string' && id === slug(name) ? name : enemy;
  });
  const packed = packPageProps(rows, ['operators']);
  return '__rowFields' in packed ? { ...props, catalogue: packed, __makerRows: true } : props;
}

export function restoreMakerProps(props: MakerProps | MakerWire): MakerProps {
  if (!('__makerRows' in props)) return props;
  const { __makerRows, ...page } = props;
  if (props.__makerRows === 2) return { ...page, catalogue: restoreMakerCatalogue(props.catalogue) };
  const rows = unpackPageProps<MakerRows>(props.catalogue);
  // Only packed catalogues reach here, so every operator is a fresh row.
  for (const op of rows.operators) if (op.icon === '') op.icon = getOperatorIconPath(op);
  if (!rows.enemies) {
    const { enemies, ...catalogue } = rows;
    return { ...page, catalogue };
  }
  const enemies = rows.enemies.map((enemy): Enemy => typeof enemy === 'string' ? [slug(enemy), enemy] : enemy);
  return { ...page, catalogue: { ...rows, enemies } };
}
