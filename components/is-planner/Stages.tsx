import { tileStyle, stageTileMark } from '@/lib/stages/stageTiles';
import type { Variant } from '@/lib/is-planner/stageTypes';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import StageView from '@/components/ccb/StageView';
import player from '@/components/ccb/BattleplanStage.module.css';
import type { TeamDeployOverride } from '@/components/stages/StageDeployBar';
import { expeditionPlayback } from '@/lib/is-planner/playback';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import StatComparison, { StatGlyph, statChange } from '@/components/ccb/StatComparison';
import enemy from '@/components/ccb/EnemyComparison.module.css';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import type { initialOperation } from '@/lib/is-planner/session';
import { compareVariants, spawnKey, enemyStats, entryNumber, hasEmergency, stagesForFloor, hasOpeningBonus } from '@/lib/is-planner/stages';
import type { EnemyStats, Stage, StageBook } from '@/lib/is-planner/stageTypes';
import type { runBuffs } from '@/lib/is-planner/runs';
import { TEXT, formatRunStat } from './strings';
import styles from './Planner.module.css';
import ui from './Stages.module.css';
import { FLOOR } from './floorStrings';

interface Props {
  returnToMap?: () => void;
  playingSurface: boolean;
  pinnedBottom: () => number;
  tileLegend: unknown;
  teamOperators: ReadonlyMap<string, TeamDeployOverride>;
  operation: typeof initialOperation;
  setOperation: (next: typeof initialOperation) => void;
  book: StageBook; floor: string; depth: number;
  stage?: Stage; select: (id: string) => void; difficulty: number;
  buffs: ReturnType<typeof runBuffs>; reveal: () => void; restore: () => void;
}

const STAGE = {
  mode: 'Operation type', normal: 'Normal', single: 'No Emergency variant',
  spawns: 'Spawns', unit: 'Stats per enemy', inspect: 'Select a name to compare stats.',
  next: 'Next variant', prev: 'Previous variant',
  preview: 'Switch variant', compare: 'Changes from Original', added: 'Added', removed: 'Removed',
  original: 'Show Original', briefing: 'Stage description', mechanics: 'Stage mechanics', same: 'Same enemies, counts and triggers',
  fixed: 'Guaranteed', possible: 'Possible reinforcements',
  perTrigger: 'Counts are per trigger. Some options exclude each other.',
  noFixed: 'No guaranteed spawns.',
  more: (count: number) => count + ' more',
  extra: (count: number) => count + (count === 1 ? ' more change' : ' more changes'),
  upcoming: (level: number) => `Extra enemies appear at difficulty ${level} and above.`,
  grade: (count: number, level: number) => `Includes ${count} from difficulty ${level}`,
  record: (index: number) => `Entry ${index}`,
};

type Change = ReturnType<typeof compareVariants>[number]['changes'][number];

function ChangeLine({ stage, change }: { stage: Stage; change: Change }) {
  const { enemy: row, before, after } = change;
  const number = entryNumber(stage, row);
  return <span className={ui.change}>
    {row.icon && <ContentImg src={row.icon} width={28} height={28} alt="" />}
    <span>
      <strong>{row.name}</strong>
      <small>{row.condition ? `${TEXT.possible} · ${row.condition}` : STAGE.fixed}
        {number && ' · ' + STAGE.record(number)}
      </small>
    </span>
    <span className={ui.quantity}>{before} → {after}</span>
  </span>;
}

function VariantChanges({ stage, comparisons, variantIndex, choose, inspect }: {
  stage: Stage; comparisons: ReturnType<typeof compareVariants>; variantIndex: number;
  choose: (index: number) => void; inspect: (key: string) => void;
}) {
  const heading = useRef<HTMLElement>(null);
  const active = comparisons[variantIndex - 1];
  function switchTo(index: number) {
    choose(index);
    heading.current?.focus({ preventScroll: true });
  }
  function changeLine(change: Change) {
    const key = spawnKey(change.enemy);
    const line = <ChangeLine stage={stage} change={change} />;
    return change.after ? <button type="button" key={key} className={`btn-bare ${ui.preview}`}
      aria-haspopup="dialog" onClick={() => inspect(key)}>
      {line}
      <span className={ui.action}>{TEXT.inspect}</span>
    </button> : <div key={key} className={ui.removed}>{line}<small>{STAGE.removed}</small></div>;
  }
  return <div className={ui.comparison}>
    <div className={ui.changeHeader}>
      <strong ref={heading} tabIndex={-1} aria-live="polite">{active ? STAGE.compare : STAGE.preview}</strong>
      {active && <button type="button" className="btn-bare" onClick={() => switchTo(0)}>{STAGE.original}</button>}
    </div>
    <div className={ui.changes}>
      {!active ? comparisons.map(({ variant, changes }, i) =>
        <button key={variant.slug} type="button" className={`btn-bare ${ui.preview}`} onClick={() => switchTo(i + 1)}>
          <strong>{variant.label}</strong>
          {changes.length ? <ChangeLine stage={stage} change={changes[0]} /> : <span>{STAGE.same}</span>}
          {changes.length > 1 && <small>{STAGE.more(changes.length - 1)}</small>}
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m8 5 5 5-5 5" /></svg>
        </button>) : active.changes.length ? active.changes.slice(0, 3).map(changeLine) : <span>{STAGE.same}</span>}
    </div>
    {active && active.changes.length > 3 && <details key={active.variant.slug}>
      <summary>{STAGE.extra(active.changes.length - 3)}</summary>
      <div className={`${ui.more} ${ui.changes}`} tabIndex={0} role="group" aria-label={STAGE.compare}>
        {active.changes.slice(3).map(changeLine)}
      </div>
    </details>}
  </div>;
}

function VariantPicker({ stage, index, choose }: { stage: Stage; index: number; choose: (next: number) => void }) {
  const count = stage.variants.length;
  return <div className={ui.picker}>
    {count > 2 && <button type="button" className="ghost btn-icon" aria-label={STAGE.prev}
      onClick={() => choose((index + count - 1) % count)}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m12 5-5 5 5 5" /></svg>
    </button>}
    <StyledSelect label={TEXT.variant} value={String(index)} className={ui.variant}
      menuMinWidth={144} onChange={next => choose(Number(next))}
      options={stage.variants.map((variant, i) => ({ value: String(i), label: variant.label }))} />
    <button type="button" className="ghost btn-icon" aria-label={STAGE.next}
      onClick={() => choose((index + 1) % count)}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m8 5 5 5-5 5" /></svg>
    </button>
  </div>;
}

const columns = [
  ['hp','HP'], ['atk','ATK'], ['def','DEF'], ['res','RES'],
  ['interval','Interval (s)'], ['moveSpeed','Speed'], ['weight','Weight'], ['physicalTaken','Phys. (%)'], ['artsTaken','Arts (%)'],
] as const;

// Round only the overview. The detail comparison and playback use the original values.
function overviewValue(key: typeof columns[number][0], value: number | null) {
  return value !== null && (key === 'hp' || key === 'atk' || key === 'def') ? Math.round(value) : value;
}

function values({ attack_interval, move_speed, ...rest }: EnemyStats) {
  return { ...rest, weight: rest.weight ?? null, interval: attack_interval, moveSpeed: move_speed };
}

function Enemies({ rows, stage, conditions, comparisons, variantIndex, choose }: {
  stage: Stage; rows: ReturnType<typeof enemyStats>['enemies']; conditions: string[];
  comparisons: ReturnType<typeof compareVariants>; variantIndex: number; choose: (index: number) => void;
}) {
  // Match the exact trigger as well as the enemy. A random draw and a coin
  // effect can have the same ID and different counts in the same variant.
  const [selected, inspect] = useState<string>();
  const row = rows.find(entry => spawnKey(entry) === selected);
  const changes = new Map(comparisons[variantIndex - 1]?.changes.map(change => [spawnKey(change.enemy), change]));
  const ordered = [...rows].sort((a, b) => Number(changes.has(spawnKey(b))) - Number(changes.has(spawnKey(a))));
  const fixed = ordered.filter(entry => !entry.condition);
  const possible = ordered.filter(entry => entry.condition);
  function label(entry: typeof rows[number]) {
    const number = entryNumber(stage, entry);
    const change = changes.get(spawnKey(entry));
    return [
      change && (change.before ? `${change.before} → ${change.after}` : STAGE.added),
      entry.condition && TEXT.possible, entry.condition,
      number && STAGE.record(number),
      entry.reinforcement && STAGE.grade(entry.reinforcement.count, entry.reinforcement.level),
    ].filter(Boolean).join(' · ');
  }
  return <section className={`panel op-section ${enemy.enemies}`}>
    <div className={ui.rosterHeader}>
      <h2 className="section-title">{TEXT.enemies}{comparisons.length > 0 && ` · ${stage.variants[variantIndex].label}`}</h2>
      <span className="hint">{STAGE.unit} · {STAGE.inspect}</span>
    </div>
    {comparisons.length > 0 && <VariantChanges stage={stage} comparisons={comparisons} variantIndex={variantIndex}
      choose={choose} inspect={inspect} />}
    {!rows.length ? <p className="hint">{TEXT.unknown}</p> : <table className={enemy.table} role="table" aria-label={TEXT.enemies}>
      <thead className={`${enemy.heading} ${ui.rosterHeading}`} role="rowgroup">
        <tr role="row"><th role="columnheader" scope="col">{TEXT.enemy}</th>
          <th role="columnheader" scope="col">{STAGE.spawns}</th>
          {columns.map(([key, title]) => <th key={key} role="columnheader" scope="col">
            <span className={enemy.columnLabel}><StatGlyph stat={key} />{title}</span>
          </th>)}
        </tr>
      </thead>
      {[fixed, possible].map(group => group.length > 0 && <tbody key={group === fixed ? 'fixed' : 'possible'}
        className={enemy.body} role="rowgroup" aria-label={group === fixed ? STAGE.fixed : STAGE.possible}>
        {group === possible && <tr className={ui.divider} role="row">
          <th scope="rowgroup" colSpan={columns.length + 2}>
            {STAGE.possible} <small>{!fixed.length && STAGE.noFixed} {STAGE.perTrigger}</small>
          </th>
        </tr>}
        {group.map((entry, i) => {
          const from = values(entry.base), to = values(entry.modified);
          const meta = label(entry);
          return <tr className={`${enemy.row} ${ui.rosterRow}`} role="row" key={i}>
            <th role="rowheader" scope="row">
              <button className={`btn-bare ${enemy.enemyButton}`} aria-haspopup="dialog" onClick={() => inspect(spawnKey(entry))}>
                {entry.icon && <ContentImg src={entry.icon} width={40} height={40} alt="" className={enemy.portrait} />}
                <span className={enemy.identity}>
                  <span className={enemy.name}>{entry.name}</span>
                  {meta && <span className={enemy.meta}>{meta}</span>}
                </span>
              </button>
            </th>
            <td role="cell" className={`${enemy.metric} ${ui.spawns}`}>
              <span className={enemy.mobileLabel}>{STAGE.spawns}</span>
              <span>{entry.count}</span>
            </td>
            {columns.map(([key, label]) => {
              const current = overviewValue(key, to[key]);
              const change = statChange(overviewValue(key, from[key]), current, formatRunStat);
              return <td key={key} role="cell" className={enemy.metric}>
                <span className={enemy.mobileLabel}>{label}</span>
                <span>{formatRunStat(current)}</span>
                <small className={change?.direction}>{change?.text}</small>
              </td>;
            })}
          </tr>;
        })}
      </tbody>)}
    </table>}
    {row && <BattleplanDialog className={ui.detail} label={row.name} onClose={() => inspect(undefined)}>
      <p className="hint">{[STAGE.unit, label(row)].filter(Boolean).join(' · ')}</p>
      <StatComparison format={formatRunStat} original={values(row.base)} modified={values(row.modified)} label={TEXT.inspect} />
      <List title={TEXT.calculated} lines={row.factors} />
      <List title={TEXT.partial} lines={conditions} />
    </BattleplanDialog>}
  </section>;
}

function List({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return <div className={styles.effects}><strong>{title}</strong>
    <ul>{Array.from(new Set(lines)).map(line => <li key={line}>{line}</li>)}</ul>
  </div>;
}

function Operation({ returnToMap, tileLegend, playingSurface, pinnedBottom, teamOperators, book, depth, stage, difficulty, buffs, close, operation, setOperation }: Props & { stage: Stage; close: () => void }) {
  const { index, emergency, opening } = operation;
  const choose = (next: number) => setOperation({ ...operation, index: next,
    emergency: emergency && hasEmergency(stage.variants[next]) });
  const variant = stage.variants[index];
  const report = enemyStats(book, stage, variant, difficulty, depth, emergency, buffs.contracts, opening);
  const active = book.difficulties.filter(level => level.level === difficulty || (level.level > 0 && level.level < difficulty));
  const applied = [...new Set([...report.applied, ...buffs.applied])];
  // Multi-line briefings put terrain and special rules after the opening line.
  const [description, ...mechanics] = variant.description?.split('\n').filter(Boolean) ?? [];
  return <div className={styles.stack}>
    <div className={styles.operation} data-is-operation="">
      <div className={styles.row}>
        <button type="button" className="btn ghost" onClick={close}>← {returnToMap ? FLOOR.back : TEXT.backToStages}</button>
        <h2 className="section-title">{stage.name}</h2>
        {stage.variants.length > 1 && <VariantPicker stage={stage} index={index} choose={choose} />}
        {hasOpeningBonus(book, difficulty) && <button type="button" className="btn" aria-pressed={opening}
          onClick={() => setOperation({ ...operation, opening: !opening })}>{TEXT.opening}</button>}
        {hasEmergency(variant) ? <SegmentedControl label={STAGE.mode}
          options={[{ value: 'normal', label: STAGE.normal }, { value: 'emergency', label: TEXT.emergency }]}
          value={emergency ? 'emergency' : 'normal'}
          onChange={mode => setOperation({ ...operation, emergency: mode === 'emergency' })} />
          : <span className="hint">{STAGE.single}</span>}
      </div>
      <div className={`panel ${player.playerWrap} ${styles.player}`}>
        {variant.map ? <HistoricalMap variant={variant} /> : playingSurface && <StageView key={variant.slug} slug={variant.slug} tileLegend={tileLegend}
          embedded rules={{
            teamOperators,
            pathBreakdown: book.season === 7 ? { key: `${difficulty}/${emergency}`, pinnedBottom } : undefined,
          }} prepare={detail => {
            const { timed, total, data } = expeditionPlayback(detail, variant, report.enemies, emergency);
            const note = !total ? TEXT.playbackMissing : timed < total ? TEXT.playbackPartial(timed, total)
              : report.enemies.some(row => row.condition) ? TEXT.playbackFixed : undefined;
            return { data, note };
          }} />}
        <div className={styles.brief}>
          <strong className="label-tag">{stage.kind}</strong>
          {!variant.noRecord && <Link prefetch={false} className="btn ghost btn-sm" href={`/stages/browse?s=${encodeURIComponent(variant.slug)}`}>
            {TEXT.stagePage} ↗
          </Link>}
        </div>
      </div>
    </div>
    <div className={`panel ${styles.report}`}>
      {applied.length > 0 && <div className={ui.applied}>
        <strong>{TEXT.calculated}</strong>
        <ul>{applied.slice(0, 3).map(line => <li key={line}>{line}</li>)}</ul>
        {applied.length > 3 && <details>
          <summary>{STAGE.more(applied.length - 3)}</summary>
          <ul>{applied.slice(3).map(line => <li key={line}>{line}</li>)}</ul>
        </details>}
      </div>}
      {emergency && variant.emergency && <p>{variant.emergency}</p>}
      {report.upcoming && <p className="hint">{STAGE.upcoming(report.upcoming)}</p>}
      <div className={ui.disclosures} key={variant.slug}>
        {mechanics.length > 0 && <details>
          <summary>{STAGE.mechanics}</summary>
          {mechanics.map((line, i) => <p key={i}>{line}</p>)}
        </details>}
        {description && <details><summary>{STAGE.briefing}</summary><p>{description}</p></details>}
        <details>
          <summary>{TEXT.rules}</summary>
          <List title={TEXT.difficultyRules} lines={active.flatMap(level => level.effects)} />
          <List title={TEXT.effects} lines={[...report.notes, ...buffs.notes]} />
          <p className="hint">{TEXT.note}</p>
        </details>
      </div>
    </div>
    <Enemies stage={stage} conditions={buffs.enemyConditions} rows={report.enemies} choose={choose} variantIndex={index}
      comparisons={compareVariants(stage, book.season, difficulty, emergency)} />
  </div>;
}

function HistoricalMap({ variant, preview = false }: { variant: Variant; preview?: boolean }) {
  const { map, tileKinds } = variant;
  if (!map?.length || !tileKinds) return null;
  return <svg className={styles.layout} viewBox={`0 0 ${map[0].length * 24} ${map.length * 24}`}
    role="img" aria-hidden={preview} aria-label={TEXT.map}>
    {map.map((row, y) => row.map((key, x) => {
      const kind = tileKinds[key];
      if (!kind) return null;
      const tile = tileStyle(kind);
      return <g key={`${x}-${y}`} transform={`translate(${x * 24} ${y * 24})`}>
        {!preview && <title>{tile.label}</title>}
        <rect x={1} y={1} width={22} height={22} fill={tile.fill} stroke={tile.stroke} />
        {tile.box && <path d="M5 5h14v14H5zM5 5l14 14M5 19L19 5" fill="none" stroke={tile.box} />}
        {tile.mark && <path d={stageTileMark(tile.mark, 0, 0, 24)} fill="none" stroke="var(--scrim-ink-bright)" />}
      </g>;
    }))}
  </svg>;
}

export function Stages(props: Props) {
  const { book, floor, stage, select, reveal, difficulty, buffs } = props;
  const rows = stagesForFloor(book, floor, props.depth, difficulty);
  const rules = book.difficulties.filter(row => row.level === difficulty || (row.level > 0 && row.level < difficulty));
  const tier = rules.at(-1);
  if (stage) return <Operation key={stage.id} {...props} stage={stage} close={() => {
    if (props.returnToMap) return props.returnToMap();
    select('');
    requestAnimationFrame(() => {
      props.restore();
      document.getElementById('is-stage-' + stage.id)?.focus({ preventScroll: true });
    });
  }} />;
  return <section className={styles.stack}>
    <div className={styles.row}>
      <h2 className="section-title">{TEXT.stages}</h2>
      <details className={styles.level}>
        <summary>{tier?.name} · {TEXT.effects}</summary>
        {tier && tier.hpPerFloor > 0 && <p className="hint">{TEXT.perFloor} · {TEXT.floorEffect(tier.hpPerFloor, tier.atkPerFloor)}</p>}
        <List title={TEXT.difficultyRules} lines={rules.flatMap(row => row.effects)} />
        <List title={TEXT.calculated} lines={buffs.applied} />
        <List title={TEXT.rules} lines={buffs.notes} />
      </details>
    </div>
    {!rows.length && <p className="hint">{TEXT.emptyFloor}</p>}
    <div className={styles.cards} data-count={rows.length}>
      {rows.map(item => {
        const art = item.variants.find(variant => variant.render)?.render;
        return <button type="button" id={'is-stage-' + item.id} key={item.id}
          className={`btn-bare ${styles.card}`} onClick={() => {
            select(item.id);
            requestAnimationFrame(reveal);
          }}>
          <span className={styles.preview}>
            {art ? <ContentImg src={art} alt="" width={400} height={225} /> : item.variants[0].map ? <HistoricalMap variant={item.variants[0]} preview /> : TEXT.mapUnavailable}
            {item.variants.length > 1 && <small>{TEXT.variants(item.variants.length)}</small>}
          </span>
          <span className={styles.cardCaption}>
            <small>{item.kind}</small>
            <strong>{item.name}</strong>
          </span>
        </button>;
      })}
    </div>
  </section>;
}
