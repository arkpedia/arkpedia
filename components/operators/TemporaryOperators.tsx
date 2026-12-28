import CatalogueLink from '@/components/ui/CatalogueLink';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { portraitPath } from '@/lib/account/portraits';
import { getBranchIconPath, getClassIconPath } from '@/lib/operators/classBranchIcons';
import { temporaryHref, type TemporaryRosterRow } from '@/lib/operators/temporaryOperators';
import { gridArrows } from '@/lib/ui/gridArrows';
import { useClassWord } from './classStrings';
import OperatorCard from './OperatorCard';
import { OPERATOR_TEXT } from './strings';
import styles from './TemporaryOperators.module.css';

export function TemporaryCards({ operators }: { operators: TemporaryRosterRow[] }) {
  const text = useSiteText(OPERATOR_TEXT);
  const classWord = useClassWord();
  return (
    <section className={styles.list} aria-label={text('temporary.title')}>
      <h2>{text('temporary.title')}</h2>
      <div className="grid roster-grid op-card-grid">
        {operators.map((op, index) => {
          const portrait = portraitPath(op.id + '#1');
          return (
            <CatalogueLink className="card roster-card" key={op.id} href={temporaryHref(op)} onKeyDown={event => gridArrows(event, index)}>
              <OperatorCard name={op.name} rarity={op.rarity} portrait={portrait} icon={portrait}
                classIcon={getClassIconPath(op.profession)} className={classWord(op.profession)}
                branchIcon={getBranchIconPath(op.branch)} branch={op.branch} />
              <span className="hint">{op.mode}</span>
            </CatalogueLink>
          );
        })}
      </div>
    </section>
  );
}
