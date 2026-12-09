import { useContext } from 'react';
import type { CcbOverviewSummary, MatrixOverviewSummary } from '@/lib/ccb/types';
import { ccbSeasonName } from '@/lib/ccb/localization';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { CCB_TEXT } from './strings';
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
  const t = useSiteText(CCB_TEXT);
  const m = useSiteText(MATRIX_TEXT);
  const { lang } = useContext(SiteTextContext);
  const matrixMode = mode === 'matrix';
  const loadingText = matrixMode ? m('loading') : t('loading');
  const errorText = matrixMode ? m('loadError') : t('loadError');
  const intro = matrixMode ? m('description') : t('description');

  return <main className={styles.workspace}>
    <div className={`panel ${styles.loading}`}>
      <p role={retry ? 'alert' : 'status'}>{retry ? errorText : loadingText}</p>
      {retry && <button type="button" className="ghost btn-sm" onClick={retry}>{t('retry')}</button>}
      <section className={styles.overview} aria-label={matrixMode ? t('archivedMatrixBatches') : t('archivedSeasons')}>
        <p className={styles.intro}>{intro}</p>
        {!matrixMode && ccbSummary && ccbSummary.seasons.length > 0 && (
          <ul className={styles.list}>
            {ccbSummary.seasons.map(season => (
              <li key={season.number} className={styles.row}>
                <strong className={styles.name}>{t('seasonLabel', { number: season.number })} · {ccbSeasonName(season, lang)}</strong>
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
                <strong className={styles.name}>{m('batch', { number: batch.number })}</strong>
                <span className={styles.meta}>{batch.stages.join(' · ')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  </main>;
}
