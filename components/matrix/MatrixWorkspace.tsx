import { moveButtonFocus } from '@/lib/ui/moveButtonFocus';
import type { CSSProperties } from 'react';
import { CcbGlyph, MatrixGlyph, MatrixPicture } from '@/components/ccb/art';
import { contractSummary, resolvedDescription } from '@/lib/ccb/modifiers';
import { asContract, indicatorSlots, matrixScore, maximumMatrixScore, type IndicatorSlot, type MatrixCatalogue, type MatrixIndicator, type MatrixStage } from '@/lib/ccb/matrix';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MATRIX_TEXT } from './strings';
import styles from './Matrix.module.css';

const HAN = /[\u3400-\u9fff]/;
const KNOWN_SELECTORS = ['professionMask', 'buildableMask', 'heightTypeMask'];
/** The game's own English where Global has run the batch. Otherwise the page's summary, but only where it is exact
 *  (every effect one it knows, aimed by nothing but class or tile, naming no unit it has no name for), else the Chinese. */
function indicatorText(row: MatrixIndicator): string {
  const contract = asContract(row);
  if (row.description) return resolvedDescription(contract);
  const plain = row.effects.every(effect => Object.keys(effect.selector).every(key => KNOWN_SELECTORS.includes(key)));
  const text = plain ? contractSummary(contract) : resolvedDescription(contract);
  return /enemy_\d+|trap_\d+|char_\d+/.test(text) ? resolvedDescription(contract) : text;
}
function describe(row: MatrixIndicator) {
  const text = indicatorText(row);
  return <span lang={HAN.test(text) ? 'zh-CN' : undefined} className={styles.text}>{text}</span>;
}
const stageName = (stage: MatrixStage) => stage.name ?? stage.originalName;

/** The batches and the four stages of the chosen one, as the game's two picking screens. */
export function MatrixHub({ batches, batchId, stageId, onBatch, onStage }: { batches: MatrixCatalogue; batchId: string; stageId: string; onBatch: (id: string) => void; onStage: (id: string) => void }) {
  const t = useSiteText(MATRIX_TEXT);
  const batch = batches.find(row => row.id === batchId) ?? batches[0];
  return <div className={styles.hub} id="ccb-battlefields">
    <section className={styles.batches} onKeyDown={moveButtonFocus} aria-label={t('batches')}>
      {batches.map(row => <button type="button" key={row.id} className={`btn-bare ${styles.batch}`} aria-pressed={row.id === batch.id} onClick={() => onBatch(row.id)}>
        <MatrixPicture id={row.pic} tall className={styles.batchArt} />
        <span className={styles.batchNumber}>#{row.number}</span>
        <strong>{t('batchName')}</strong>
        <span className={styles.pips} aria-hidden="true">{row.stages.map(item => <i key={item.id} />)}</span>
      </button>)}
    </section>
    <section className={styles.stages} onKeyDown={moveButtonFocus} aria-label={t('batchStages', { number: batch.number })}>
      {batch.stages.map(row => <button type="button" key={row.id} className={`btn-bare ${styles.stage}`} aria-pressed={row.id === stageId} onClick={() => onStage(row.id)}>
        <MatrixPicture id={row.pic} className={styles.stageArt} />
        <span className={styles.stageOrigin}>
          <span lang={row.origin ? undefined : 'zh-CN'}>{row.origin ?? row.originalOrigin}</span>
          <span className={styles.tag} lang={row.originType ? undefined : 'zh-CN'}>{row.originType ?? row.originalOriginType}</span>
        </span>
        <strong className={styles.stageCode}>{row.code}</strong>
        <span className={styles.stageBest}><b>{maximumMatrixScore(row)}</b><span>{t('scoreMax')}</span></span>
        <CcbGlyph kind="stagelogo" id={row.logo} className={styles.stageLogo} />
      </button>)}
    </section>
    {!batch.official && <p className={styles.note}>{t('unofficial')}</p>}
  </div>;
}

/** One stage's indicators as the game lays them out: BASE and EXTRA rows, what is chosen, and the score. */
export function MatrixBoard({ stage, selected, onToggle, onClear }: { stage: MatrixStage; selected: readonly string[]; onToggle: (id: string) => void; onClear: () => void }) {
  const t = useSiteText(MATRIX_TEXT);
  const score = matrixScore(stage, selected);
  const chosen = stage.indicators.filter(row => selected.includes(row.id));
  const text = stage.description ?? stage.originalDescription;
  // data-hcm-*: the entrance played when a stage is chosen (styles/core/motion.css). The caller keys the board by stage.
  return <section className={styles.board} data-hcm-board aria-label={t('indicators', { stage: stageName(stage) })}>
    <span className={styles.scan} data-hcm-scan aria-hidden="true" />
    <span className={styles.tear} data-hcm-tear="a" aria-hidden="true" />
    <span className={styles.tear} data-hcm-tear="b" aria-hidden="true" />
    <header className={styles.boardHead} data-hcm-head>
      <h2 className="entity-title" lang={stage.name ? undefined : 'zh-CN'}>#{stageName(stage)}</h2>
      <span className={styles.kicker}>{stage.code} · <span lang={stage.origin ? undefined : 'zh-CN'}>{stage.origin ?? stage.originalOrigin}</span></span>
    </header>
    <div className={styles.rows} data-hcm-body>
      <IndicatorRows label={t('base')} slots={indicatorSlots(stage, true)} selected={selected} onToggle={onToggle} />
      <IndicatorRows label={t('extra')} slots={indicatorSlots(stage, false)} selected={selected} onToggle={onToggle} />
      <p className={styles.stageText} lang={stage.description ? undefined : 'zh-CN'}>{text}</p>
    </div>
    <aside className={styles.readout} data-hcm-readout>
      <div className={styles.readoutScroll}>
      <h3 className="entity-title entity-title-xs" lang={stage.series ? undefined : 'zh-CN'}>{stage.series ?? stage.originalSeries}</h3>
      <ul>{chosen.filter(row => row.essential).map(row => <li key={row.id}>
        <span className={styles.badge} title={row.exclusion ? t('orHint') : t('fixedHint')}>{row.exclusion ? t('or') : t('fixed')}</span>{describe(row)}
      </li>)}</ul>
      <h3 className="entity-title entity-title-xs">{t('condition')}</h3>
      {chosen.some(row => !row.essential) ? <ul>{chosen.filter(row => !row.essential).map(row => <li key={row.id}>
        <span className={styles.badge}>{row.score}</span>{describe(row)}
      </li>)}</ul> : <ul><li className={styles.empty}>{t('noExtra')}</li></ul>}
      </div>
    </aside>
    <footer className={styles.bar}>
      <span className={styles.thresholds}>{t('thresholds', { medal: stage.medalScore, plated: stage.platedScore })}</span>
      <button type="button" className="ghost btn-sm scrim-control" disabled={!chosen.some(row => !row.essential)} onClick={onClear}>{t('clear')}</button>
      <span className={styles.medals}>
        <span data-on={score >= stage.medalScore || undefined}>{t('medal')}</span>
        <span data-on={score >= stage.platedScore || undefined}>{t('trimmed')}</span>
      </span>
      <span className={styles.score}><span className={styles.kicker}>{t('score')}</span><output aria-label={t('score')}>{score}</output><small>{t('maximum', { count: maximumMatrixScore(stage) })}</small></span>
    </footer>
  </section>;
}

function IndicatorRows({ label, slots, selected, onToggle }: { label: string; slots: IndicatorSlot[]; selected: readonly string[]; onToggle: (id: string) => void }) {
  const t = useSiteText(MATRIX_TEXT);
  return <div className={styles.band} role="group" aria-label={label}>
    <span className={styles.bandLabel}>{label}</span>
    <div className={styles.slots}>
      {slots.map((slot, index) => <span key={slot.key} className={styles.slot} data-hcm-slot style={{ '--hcm-i': index } as CSSProperties} data-group={slot.alternatives.length > 1 || undefined}
        {...(slot.alternatives.length > 1 ? { role: 'group', 'aria-label': t('orHint') } : {})}>
        {slot.fixed ? <span className={styles.mark} title={t('fixedHint')}>{t('fixed')}</span> : slot.alternatives.length > 1 || slot.alternatives[0].essential ? <span className={styles.mark} title={t('orHint')}>{t('or')}</span> : null}
        {slot.alternatives.map((row, index) => {
          const on = selected.includes(row.id), text = indicatorText(row);
          return <button type="button" key={row.id} className={`btn-bare ${styles.tile}`} aria-pressed={on} disabled={slot.fixed}
            title={text} aria-label={`${text}${row.essential ? '' : `, ${row.score}`}`} onClick={() => onToggle(row.id)}>
            <span className={styles.hex} aria-hidden="true">{row.icon || slot.fixed ? <MatrixGlyph id={row.icon ?? 'r_base'} className={styles.glyph} /> : row.essential ? 'AB'[index] ?? index + 1 : row.score}</span>
            {row.icon && !row.essential && <span className={styles.points} aria-hidden="true">{row.score}</span>}
          </button>;
        })}
      </span>)}
    </div>
  </div>;
}
