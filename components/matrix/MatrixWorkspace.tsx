import { useState } from 'react';
import { CcbGlyph } from '@/components/ccb/art';
import { contractSummary } from '@/lib/ccb/modifiers';
import { asContract, baseSelection, indicatorSlots, matrixScore, maximumMatrixScore, toggleIndicator, type IndicatorSlot, type MatrixArchive, type MatrixIndicator, type MatrixStage } from '@/lib/ccb/matrix';
import { MATRIX_TEXT as T } from './strings';
import styles from './Matrix.module.css';

const HAN = /[\u3400-\u9fff]/;
const KNOWN_SELECTORS = ['professionMask', 'buildableMask', 'heightTypeMask'];
/** The page's own English summary only where it is exact: every effect one it knows, aimed by nothing but class or
 *  tile, and naming no enemy the page has no name for. The game's text otherwise. */
function indicatorText(row: MatrixIndicator): string {
  const plain = row.effects.every(effect => Object.keys(effect.selector).every(key => KNOWN_SELECTORS.includes(key)));
  const text = plain ? contractSummary(asContract(row)) : row.description;
  return /enemy_\d+|trap_\d+|char_\d+/.test(text) ? row.description : text;
}
function describe(row: MatrixIndicator) {
  const text = indicatorText(row);
  return <span lang={HAN.test(text) ? 'zh-CN' : undefined} className={styles.text}>{text}</span>;
}
const stageName = (stage: MatrixStage) => stage.name ?? stage.originalName;

/** The Holographic Combat Matrix as the game lays it out: batches, their four stages, then one stage's indicators. */
export default function MatrixWorkspace({ batches, source }: MatrixArchive) {
  const [batchId, setBatch] = useState(batches[0].id);
  const batch = batches.find(row => row.id === batchId) ?? batches[0];
  const [stageId, setStage] = useState(batch.stages[0].id);
  const stage = batch.stages.find(row => row.id === stageId) ?? batch.stages[0];
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const selected = selections[stage.id] ?? baseSelection(stage);
  const score = matrixScore(stage, selected);
  const chosen = stage.indicators.filter(row => selected.includes(row.id));
  const official = batch.stages.every(row => row.name);
  const toggle = (id: string) => setSelections(current => ({ ...current, [stage.id]: toggleIndicator(stage, current[stage.id] ?? baseSelection(stage), id) }));
  const rows = (essential: boolean) => indicatorSlots(stage, essential);

  return <main className={styles.workspace}>
    <section className={styles.batches} aria-label={T.batches}>
      {batches.map(row => <button type="button" key={row.id} className={`btn-bare ${styles.batch}`} aria-pressed={row.id === batch.id}
        onClick={() => { setBatch(row.id); setStage(row.stages[0].id); }}>
        <span className={styles.batchNumber}>#{row.number}</span>
        <strong>{T.batchName}</strong>
        <span className={styles.pips} aria-hidden="true">{row.stages.map(item => <i key={item.id} />)}</span>
      </button>)}
    </section>

    <section className={styles.stages} aria-label={`${T.batch(batch.number)}: ${T.stages}`}>
      {batch.stages.map(row => <button type="button" key={row.id} className={`btn-bare ${styles.stage}`} aria-pressed={row.id === stage.id} onClick={() => setStage(row.id)}>
        <span className={styles.stageOrigin}>
          <span lang={row.origin ? undefined : 'zh-CN'}>{row.origin ?? row.originalOrigin}</span>
          <span className={styles.tag} lang={row.originType ? undefined : 'zh-CN'}>{row.originType ?? row.originalOriginType}</span>
        </span>
        <strong className={styles.stageCode}>{row.code}</strong>
        <span className={styles.stageBest}><b>{maximumMatrixScore(row)}</b><span>{T.score} max</span></span>
        <CcbGlyph kind="stagelogo" id={row.logo} className={styles.stageLogo} />
      </button>)}
    </section>
    {!official && <p className={styles.note}>{T.unofficial}</p>}

    <section className={styles.board} aria-label={stageName(stage)}>
      <header className={styles.boardHead}>
        <h2 lang={stage.name ? undefined : 'zh-CN'}>#{stageName(stage)}</h2>
        <span className={styles.kicker}>{stage.code} · <span lang={stage.origin ? undefined : 'zh-CN'}>{stage.origin ?? stage.originalOrigin}</span></span>
      </header>
      <div className={styles.rows}>
        <IndicatorRows label={T.base} slots={rows(true)} selected={selected} onToggle={toggle} />
        <IndicatorRows label={T.extra} slots={rows(false)} selected={selected} onToggle={toggle} />
      </div>
      <aside className={styles.readout} aria-live="polite">
        <h3 lang={stage.series ? undefined : 'zh-CN'}>{stage.series ?? stage.originalSeries}</h3>
        <ul>{chosen.filter(row => row.essential).map(row => <li key={row.id}>
          <span className={styles.badge} title={row.exclusion ? T.orHint : T.fixedHint}>{row.exclusion ? T.or : T.fixed}</span>{describe(row)}
        </li>)}</ul>
        <h3>{T.condition}</h3>
        {chosen.some(row => !row.essential) ? <ul>{chosen.filter(row => !row.essential).map(row => <li key={row.id}>
          <span className={styles.badge}>{row.score}</span>{describe(row)}
        </li>)}</ul> : <p className={styles.empty}>{T.noExtra}</p>}
      </aside>
      <footer className={styles.bar}>
        <span className={styles.thresholds}>{T.thresholds(stage.medalScore, stage.platedScore)}</span>
        <button type="button" className="ghost btn-sm" disabled={!chosen.some(row => !row.essential)}
          onClick={() => setSelections(current => ({ ...current, [stage.id]: (current[stage.id] ?? []).filter(id => stage.indicators.find(row => row.id === id)?.essential) }))}>{T.clear}</button>
        <span className={styles.medals}>
          <span data-on={score >= stage.medalScore || undefined}>{T.medal}</span>
          <span data-on={score >= stage.platedScore || undefined}>{T.trimmed}</span>
        </span>
        <span className={styles.score}><span className={styles.kicker}>{T.score}</span><output aria-label={T.score}>{score}</output><small>{T.maximum(maximumMatrixScore(stage))}</small></span>
      </footer>
    </section>

    <details className={styles.source}>
      <summary>Archive notes</summary>
      <p>{T.chineseTexts}</p>
      <p lang="zh-CN" className={styles.stageText}>{stage.description}</p>
      <a className="ghost btn-sm" href={source} target="_blank" rel="noreferrer">{T.source}</a>
    </details>
  </main>;
}

function IndicatorRows({ label, slots, selected, onToggle }: { label: string; slots: IndicatorSlot[]; selected: readonly string[]; onToggle: (id: string) => void }) {
  return <div className={styles.band} role="group" aria-label={label}>
    <span className={styles.bandLabel}>{label}</span>
    <div className={styles.slots}>
      {slots.map(slot => <span key={slot.key} className={styles.slot} data-group={slot.alternatives.length > 1 || undefined}>
        {slot.fixed ? <span className={styles.mark} title={T.fixedHint}>{T.fixed}</span> : slot.alternatives.length > 1 || slot.alternatives[0].essential ? <span className={styles.mark} title={T.orHint}>{T.or}</span> : null}
        {slot.alternatives.map((row, index) => {
          const on = selected.includes(row.id), text = indicatorText(row);
          // The game's indicator glyphs are not in the art repository yet: an extra tile shows its score, a base one its letter.
          return <button type="button" key={row.id} className={`btn-bare ${styles.tile}`} aria-pressed={on} disabled={slot.fixed}
            title={text} aria-label={`${text}${row.essential ? '' : `, ${row.score}`}`} onClick={() => onToggle(row.id)}>
            <span className={styles.hex} aria-hidden="true">{row.essential ? slot.fixed ? '◆' : 'AB'[index] ?? index + 1 : row.score}</span>
          </button>;
        })}
      </span>)}
    </div>
  </div>;
}
