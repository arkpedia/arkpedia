import type { CcbOverviewSummary, MatrixOverviewSummary } from '@/lib/ccb/types';
import { CCB_TEXT as T } from './strings';
import { MATRIX_TEXT } from '@/components/matrix/strings';
import styles from './BattleplanLoading.module.css';

export default function BattleplanLoading({
  retry,
  mode = 'ccb',
  ccbSummary,
  matrixSummary,
}: {
  retry?: () => void;
  mode?: 'ccb' | 'matrix';
  ccbSummary?: CcbOverviewSummary | null;
  matrixSummary?: MatrixOverviewSummary | null;
}) {
  const matrixMode = mode === 'matrix';
  const loadingText = matrixMode ? MATRIX_TEXT.loading : T.loading;
  const errorText = matrixMode ? MATRIX_TEXT.loadError : 'The battleplan could not load.';
  const intro = matrixMode
    ? MATRIX_TEXT.description
    : 'Select Contingency Contract Battleplan maps and contracts, then compare original and modified operator and enemy stats.';

  return <main className={styles.workspace}>
    <div className={`panel ${styles.loading}`}>
      <p role={retry ? 'alert' : 'status'}>{retry ? errorText : loadingText}</p>
      {retry && <button type="button" className="ghost btn-sm" onClick={retry}>Try again</button>}
      <section className={styles.overview} aria-label={matrixMode ? 'Archived Holographic Combat Matrix batches' : 'Archived Contingency Contract seasons'}>
        <p className={styles.intro}>{intro}</p>
        {!matrixMode && ccbSummary && ccbSummary.seasons.length > 0 && (
          <ul className={styles.list}>
            {ccbSummary.seasons.map(season => (
              <li key={season.number} className={styles.row}>
                <strong className={styles.name}>{T.seasonLabel(season.number)} · {season.name}</strong>
                <span className={styles.meta}>
                  {season.permanent}{season.rotating.length ? ` · ${season.rotating.join(', ')}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        {matrixMode && matrixSummary && matrixSummary.batches.length > 0 && (
          <ul className={styles.list}>
            {matrixSummary.batches.map(batch => (
              <li key={batch.number} className={styles.row}>
                <strong className={styles.name}>{MATRIX_TEXT.batch(batch.number)}</strong>
                <span className={styles.meta}>{batch.stages.join(' · ')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  </main>;
}
