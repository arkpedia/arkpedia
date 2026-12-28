import { useCallback, useEffect, useMemo, useState } from 'react';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import { ContentImg } from '@/components/content/ContentImage';
import NumberInput from '@/components/ui/NumberInput';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { nodePriorities, type FieldGuide, type FloorMaps, type GuideSection, type RouteStatus } from '@/lib/is-planner/guide';
import type { Stage } from '@/lib/is-planner/stageTypes';
import { chargeLimit, carryCharges, confirmCharges, setCharges, tradeoffText, type RouteMode, chooseLayout, defaultFloorDraft, moveFloor, planFloor, setNode, toggleEdge, undoFloor,
  type FloorDraft, type FloorMove, type FloorPath, type FloorSnapshot, type FloorTwoData } from '@/lib/is-planner/floorRoute';
import { Connections, coord, FloorBoard, Setup, tile } from './FloorBoard';
import { FloorInventory, type Inventory } from './FloorInventory';
import SegmentedControl from '@/components/ui/SegmentedControl';
import MapIcon from './MapIcon';
import { Companion } from './Companion';
import { SquadGuide } from './SquadGuide';
import { FloorRoads } from './FloorRoads';
import { useFloorTracking } from './FloorTracking';
import { FLOOR as F } from './floorStrings';
import css from './FloorMap.module.css';

interface Props {
  guide: FieldGuide;
  data: FloorTwoData;
  floor: number;
  maps: FloorMaps;
  change: (floor: number, draft?: FloorDraft) => void;
  example: boolean;
  setExample: (show: boolean) => void;
  route?: RouteStatus;
  inventory?: Inventory;
  autoInventory?: boolean;
  active?: boolean;
  visit?: (section: GuideSection, id?: string) => void;
  stages: Stage[];
  openStage?: (stage: Stage) => void;
}

function exampleMap(data: FloorTwoData) {
  const demo = chooseLayout(defaultFloorDraft(), data.layouts.find(layout => layout.id === 3) ?? data.layouts[0]);
  return { ...demo, energy: 5, nodes: {
    1: 'EXPEDITION', 2: 'INCIDENT', 3: 'REST', 4: 'EMPTY', 7: 'LIGHT',
    8: 'BATTLE_SHOP', 11: 'BATTLE_NORMAL', 16: 'EMPTY',
  } };
}

export default function FloorMap(props: Props) {
  const { data, floor, maps, example, change, setExample, guide } = props;
  // The example never writes to sessionStorage or seeds the reader's inventory.
  const [demo, setDemo] = useState<FloorDraft>(() => exampleMap(guide.floor2 ?? data));
  const draft = example ? demo : maps[floor];
  const source = floor === 2 ? undefined : guide.floorLayoutSource;
  const active = props.active ?? true;
  const saveMap = useCallback((number: number, next: FloorDraft) => {
    const fresh = !Object.prototype.hasOwnProperty.call(maps, number);
    change(number, fresh ? carryCharges(maps[number - 1], next, data) : next);
  }, [change, data, maps]);
  const tracking = useFloorTracking({ guide, floor, maps, run: props.inventory, autoInventory: props.autoInventory,
    enabled: active && !example, change: saveMap });
  const [confirm, setConfirm] = useState<number>();
  if (confirm !== undefined && confirm !== floor) setConfirm(undefined);
  const [summary, setSummary] = useState('');
  const companion = !!props.inventory?.operators?.length && !!props.inventory.advice && !example;
  const [version, restart] = useState(0);
  const reset = () => {
    if (example) setDemo(exampleMap(data));
    else {
      // Returning to setup must require a fresh window choice and review.
      tracking.stop();
      change(floor, undefined);
    }
    restart(value => value + 1);
    setConfirm(undefined);
  };
  const workspace = <>
    {props.inventory?.toggleStep && props.route && !example &&
      <EndingChecklist route={props.route} inventory={props.inventory} />}
    {!draft ? <Setup key={floor} data={data} active={active && !tracking.sharing} tracking={<>{tracking.controls}{tracking.note}</>}
      guide={guide} maps={maps} save={saveMap} demo={floor === 2 ? () => setExample(true) : undefined} /> :
      <Navigator {...props} report={companion ? setSummary : undefined} key={floor + String(example) + version} draft={draft} save={example ? setDemo : tracking.edit} tracking={tracking}
        reset={() => example ? reset() : setConfirm(floor)} />}
  </>;
  return <section className={css.map} aria-label={F.map}>
    {!!props.inventory?.operators?.length && !example && <SquadGuide inventory={props.inventory} guide={guide} draft={draft} floor={floor} route={props.route}
      offers={tracking.offers} scan={tracking.live ? tracking.readOffers : undefined} />}
    {companion && props.inventory ? <Companion inventory={props.inventory} guide={guide} draft={draft} floor={floor}
      route={props.route} offers={tracking.offers} next={draft ? summary : ''} held={tracking.hidden || tracking.waiting}>
      {workspace}
    </Companion> : workspace}
    <details className={css.notes}>
      <summary>{F.source}</summary>
      <p>{(source ?? data.source).credit} <a href={(source ?? data.source).url} target="_blank" rel="noopener noreferrer">{F.credits} <ExternalLinkIcon /></a>
        {source && <> · <a href={source.observationsUrl} target="_blank" rel="noopener noreferrer">{F.observations} <ExternalLinkIcon /></a></>}</p>
      <pre>{data.source.notice}{'\n'}{data.source.license}</pre>
    </details>
    {confirm === floor && <BattleplanDialog label={F.change} onClose={() => setConfirm(undefined)}>
      <p>{F.replace}</p>
      <button className="btn danger" onClick={reset}>{F.restart}</button>
    </BattleplanDialog>}
  </section>;
}

function AppliedInventory({ inventory, draft, data }: { inventory: Inventory; draft: FloorDraft; data: FloorTwoData }) {
  const { owned, artifacts, parts = [], materials = {}, operators = [], recruited = [] } = inventory;
  const rows = [
    ...data.artifacts.filter(item => draft.uses[item.id] || draft.unknownUses?.includes(item.id))
      .map(item => ({ ...item, note: (draft.uses[item.id] ?? '?') + (draft.uses[item.id] === 1 ? ' use' : ' uses') })),
    ...parts.filter(item => materials[item.id]).map(item => ({ ...item, note: '×' + materials[item.id] })),
  ];
  const relics = artifacts.filter(item => owned.includes(item.id));
  const squad = operators.filter(op => recruited.includes(op.id));
  const [names, showNames] = useState(false);
  if (!rows.length && !squad.length && !relics.length) return null;
  return <section className={css.inventoryBar} aria-label="Applied inventory">
    <div className={css.toolbar}>
      <strong>Applied inventory · {owned.length} collectibles · {recruited.length} operators</strong>
      {!!(squad.length || relics.length) && <button className="btn-bare" aria-pressed={names}
        onClick={() => showNames(!names)}>{names ? 'Hide names' : 'Show names'}</button>}
    </div>
    {!!rows.length && <div className={css.row}>
      {rows.map(item => <span key={item.id} className={css.item}>
        {item.icon && <ContentImg src={item.icon} width={28} height={28} alt="" />}
        {item.name} {item.note}
      </span>)}
    </div>}
    <div className={css.belt} data-expanded={names || undefined}>
      {[relics, squad].map((group, i) => !!group.length && <div key={i} role="list" aria-label={i ? 'Operators' : 'Collectibles'}>
        {group.map(item => <span role="listitem" key={item.id} title={item.name}>
          {item.icon && <ContentImg src={item.icon} width={36} height={36} alt={names ? '' : item.name} />}
          {(names || !item.icon) && item.name}
        </span>)}
      </div>)}
    </div>
  </section>;
}

function EndingChecklist({ route, inventory }: { route: RouteStatus; inventory: Inventory }) {
  const conflict = inventory.artifacts.find(item => item.id === route.conflict?.id);
  return <details className={css.checklist}>
    <summary>{F.checklist} · {route.completed}/{route.required.length}
      {conflict && <b className={css.warning}> · {conflict.name} · {F.routeBlocked} {route.ending.name}</b>}
    </summary>
    <div className={css.stack}>
      {route.steps.map(step => <label key={step.key} className="check">
        <input type="checkbox" checked={step.done} disabled={step.automatic || !!step.conflict}
          onChange={() => inventory.toggleStep?.(step.key)} />
        <span>{step.title}</span>
      </label>)}
    </div>
  </details>;
}

function Counter({ label, value, max, change }: { label: string; value: number | ''; max: number; change: (n: number) => void }) {
  return <div className={css.counter}>
    <button className="btn ghost btn-sm" disabled={!value} aria-label={'− ' + label} onClick={() => change(Number(value) - 1)}>−</button>
    <NumberInput className="number-input" aria-label={label} value={value} placeholder="?" min={0} max={max} inputMode="numeric"
      onChange={event => change(Math.max(0, Math.min(max, Math.floor(event.target.valueAsNumber))))} />
    <button className="btn ghost btn-sm" disabled={Number(value) >= max} aria-label={'+ ' + label} onClick={() => change(Number(value) + 1)}>+</button>
  </div>;
}

// Several objectives can give the same walk. Keep the most specific label.
function distinct(paths: FloorPath[], selected?: FloorPath['goal']) {
  const priority = ['via', 'ending', 'direct', 'safe', 'reward'];
  const unique = new Map<string, FloorPath>();
  for (const path of [...paths].sort((a, b) => priority.indexOf(a.goal) - priority.indexOf(b.goal))) {
    const key = path.cells.join('.');
    if (!unique.has(key) || path.goal === selected) unique.set(key, path);
  }
  return [...unique.values()];
}

function Navigator({ report, data, guide, inventory, tracking, draft, route, example, setExample, save, reset, visit, stages, openStage }:
  Props & { report?: (summary: string) => void; tracking: ReturnType<typeof useFloorTracking>; draft: FloorDraft; save: (value: FloorDraft) => void; reset: () => void }) {
  const [via, setVia] = useState<number | undefined>(example && !draft.resolved.includes(1) ? 1 : undefined);
  // A move may arrive through a confirmed click or a window observation.
  if (via === draft.current) setVia(undefined);
  const [focus, setFocus] = useState<number>();
  const [goal, setGoal] = useState<FloorPath['goal']>();
  // Pair transient UI choices with the engine's bounded snapshots. These
  // belong to this view, not the reader's saved game observations.
  const [choices] = useState(() => new WeakMap<FloorSnapshot, { via?: number; goal?: FloorPath['goal'] }>());
  const [dialog, open] = useState<'edit' | 'items' | 'stage' | 'moves'>();
  const close = () => open(undefined);
  const [mode, changeMode] = useState<RouteMode>('save');
  const plan = useMemo(() => planFloor(draft, data, route, via, mode), [draft, data, route, via, mode]);
  const paths = distinct(plan.paths, goal);
  const path = paths.find(p => p.goal === goal) ?? paths[0];
  const next = path?.steps[0];
  const here = draft.current;
  const summary = here === null ? '' : [coord(here, draft.width),
    tracking.energyMissing ? 'Energy unknown' : draft.energy + ' Energy',
    next ? '→ ' + coord(next.to, draft.width) + ' · ' + tile(draft, guide.nodes, next.to).label +
      (next.artifact ? ' · ' + data.artifacts.find(a => a.id === next.artifact)?.name : ' · Walk') : ''].filter(Boolean).join(' ');
  useEffect(() => { report?.(summary); }, [report, summary]);
  const id = focus ?? next?.to ?? here ?? 0;
  const { node, label } = tile(draft, guide.nodes, id);
  const target = guide.nodes.find(n => n.id === plan.target);
  const linked = node && nodePriorities(guide, route?.ending.id).find(n => n.node.id === node.id)?.scene;
  const combat = node && ['BATTLE_NORMAL', 'BATTLE_ELITE', 'BATTLE_BOSS'].includes(node.id);
  const boss = draft.exits.some(cell => draft.nodes[cell] === 'BATTLE_BOSS');
  const bossFloor = data.layouts.some(layout => layout.bosses?.length);
  const operations = stages.filter(stage => (node?.id === 'BATTLE_BOSS') === (stage.kind === 'Dreadful Foe'));
  const count = data.artifacts.filter(item => !item.random && !!draft.uses[item.id]).length;
  const strategies = (['walk', 'save', 'spend'] as const).map(key => {
    const option = plan.options[key].find(candidate => candidate.goal === path?.goal);
    const title = F[key];
    return { value: key, label: option ? title + ' · ' + option.energy : title, ariaLabel: title };
  });
  const set = (kind: string) => {
    save(setNode(draft, id, kind));
    close();
  };
  const move = (step: FloorMove) => {
    const moved = moveFloor(draft, data, step);
    if (moved === draft) return;
    const previous = moved.history.at(-1);
    if (previous) choices.set(previous, { via, goal });
    save(moved);
    setFocus(undefined);
    close();
  };
  const undo = () => {
    const previous = draft.history.at(-1);
    const choice = previous && choices.get(previous);
    setVia(choice?.via);
    setGoal(choice?.goal);
    setFocus(undefined);
    save(undoFloor(draft));
  };
  const cost = (step: FloorMove) => [data.artifacts.find(item => item.id === step.artifact)?.name ?? F.walk,
    (step.energy ? '−' : '') + step.energy + (step.gain ? ' +' + step.gain : '') + ' ' + F.energy].join(' · ');
  const name = (cell: number) => coord(cell, draft.width) + ' · ' + tile(draft, guide.nodes, cell).label;
  const waypoint = (cell: number | undefined) => {
    setVia(cell);
    setGoal(undefined);
    setFocus(undefined);
  };
  return <>
    <div className={css.toolbar} data-tracking={tracking.sharing || undefined}>
      <div className={css.row}>
        {tracking.controls}
        {draft.floor === 2 && <button className="btn ghost btn-sm" onClick={() => setExample(!example)}>{example ? F.mine : F.example}</button>}
        <button className="btn ghost btn-sm" onClick={reset}>{example ? F.reset : F.change}</button>
      </div>
      <div className={css.row}>
        {inventory && !example && <button className="btn btn-sm" onClick={tracking.openInventory}><MapIcon name="bag" size={16} />{F.scan}{tracking.candidates.length ? ' · ' + tracking.candidates.length + ' ' + F.found : ''}</button>}
        <button className="btn btn-sm" onClick={() => open('items')}>{F.parts}{count ? ' · ' + count : ''}</button>
      </div>
    </div>
    <div className={css.columns}>
      <div className={`${css.stack} ${css.mapPanel}`}>
        <div className={css.mapHead} role="group" aria-label="Position and Energy">
          <div>
            <strong><MapIcon name="position" size={17} />{here === null ? F.currentTile : name(here)}</strong>
            <span>{example ? F.preview : draft.layout ? F.layout + ' ' + draft.layout : F.custom}</span>
          </div>
          <div className={css.counter}>
            <strong><MapIcon name="energy" size={17} />{F.energy}</strong>
            <Counter label={F.energy} value={tracking.energyMissing ? '' : draft.energy} max={999} change={energy => save({ ...draft, energy })} />
          </div>
        </div>
        <FloorBoard draft={draft} checked={tracking.roads} nodes={guide.nodes} path={path?.cells ?? []} selected={id} select={cell => {
          setFocus(cell);
          if (!draft.nodes[cell] && !draft.exits.includes(cell) && cell !== here) open('edit');
        }} />
        <div className={css.row}>
          {id !== here && <strong>{name(id)}</strong>}
          <button className="btn btn-sm" onClick={() => open('edit')}>{F.edit}</button>
          {!example && <FloorRoads draft={draft} live={tracking.live} save={save} />}
          {id !== here && <button className="btn ghost btn-sm" aria-pressed={via === id}
            onClick={() => waypoint(via === id ? undefined : id)}>{via === id ? F.skip : F.routeVia}</button>}
          {combat && openStage && operations.length ? <button className="btn btn-sm" onClick={() => open('stage')}>{F.stage}</button> :
            visit && (linked || node?.id === 'INCIDENT') && <button className="btn btn-sm" onClick={() => visit('encounters', node?.id === 'INCIDENT' ? undefined : linked?.id)}>
              {node?.id === 'INCIDENT' ? F.choices : linked?.name.en} ↗
            </button>}
        </div>
        <p className="hint">{node?.tip ?? (label === F.unknown ? F.unknownHelp : F.editHint)}</p>
      </div>
      <div className={`${css.stack} ${css.routePanel}`}>
        {!tracking.waiting && <div className={css.next} aria-live="polite">
          {plan.issue ? <strong>{bossFloor && plan.issue === 'exit' ? F.missingBoss : boss && plan.issue === 'arrived' ? F.bossArrival : boss && plan.issue === 'unreachable' ? F.noBoss : F.issues[plan.issue]}</strong> :
            next && <>
              <strong>{F.next} · {name(next.to)}</strong>
              <div className={css.row}>
                <span>{cost(next)}</span>
                {!tracking.live && <button className="btn primary" disabled={draft.energy < next.energy} onClick={() => move(next)}>{F.move}</button>}
                {!tracking.live && plan.moves.length > 1 && <button className="btn ghost btn-sm" onClick={() => open('moves')}>{F.other}</button>}
              </div>
              {tracking.live && <p>{tracking.hidden ? 'Wait for the map to return before following this route.' : tracking.hint}</p>}
              {!tracking.live && !draft.energy && next.energy > 0 && <p>{F.enter}</p>}
            </>}
        </div>}
        {tracking.note}
        {draft.checkCharges ? <p className={css.warning}>{F.check}</p> : draft.unknownUses?.length ? <p className="hint">{F.unknownItems}</p> :
          draft.carriedFrom && count > 0 ? <p className="hint">{F.carried} {draft.carriedFrom}</p> : null}
        <div className={css.row}>
          <h2 className="section-title">{tracking.hidden || tracking.waiting ? 'Last confirmed route' : F.compare}</h2>
          <button className="btn ghost btn-sm" disabled={tracking.live || !draft.history.length} onClick={undo}>{F.undo}</button>
        </div>
        {tracking.waiting && <p className="hint">Route paused · last seen at {here !== null ? coord(here, draft.width) : 'an unknown tile'}</p>}
        {count > 0 && !draft.checkCharges && <>
          <span className="hint">{F.strategy}</span>
          <SegmentedControl label={F.mode} value={mode} options={strategies} className={css.scanModes} onChange={changeMode} />
          {path && <p className={css.explain}>Planned use · {tradeoffText(path, plan.options.walk.find(p => p.goal === path.goal), data)}</p>}
        </>}
        {paths.length > 0 && <div className={css.paths}>
          {paths.map(p => {
            const title = p.goal === 'via' && via !== undefined ? F.via + ' ' + tile(draft, guide.nodes, via).label :
              p.goal === 'ending' ? F.via + ' ' + target?.name.en : p.goal === 'via' ? F.via : p.goal === 'direct' && boss ? F.toBoss : F[p.goal];
            const left = p.left;
            return <button key={p.goal} className={`btn-bare ${css.choice}`} aria-pressed={path === p}
              onClick={() => { setGoal(p.goal); setFocus(undefined); }}>
              <strong>{title}</strong>
              <span>{p.energy} {p.steps.some(step => step.gain) ? F.minimum : F.energy} · <b data-short={(!tracking.energyMissing && p.shortage) || undefined}>
                {tracking.energyMissing ? 'Energy unconfirmed' : p.shortage ? p.shortage + ' ' + F.short : left + ' ' + F.left}</b></span>
              <span>{F.fights(p.combat)} · {p.unknown} {F.hidden}</span>
            </button>;
          })}
        </div>}
        {via !== undefined && !paths.some(p => p.goal === 'via') && <div className={css.row}>
          {F.unreachable} <button className="btn btn-sm" onClick={() => waypoint(undefined)}>{F.skip}</button>
        </div>}
        {path && !tracking.energyMissing && draft.energy > 0 && path.shortage > 0 && <p className={css.warning}>{boss ? F.bossWarning : F.hunt}</p>}
        {boss && !(draft.energy && path?.shortage) && <p className="hint">{F.bossHelp}</p>}
        {target && !plan.paths.some(p => p.goal === 'ending') && <p>{target.name.en} · {F.noTarget}</p>}
        {path && <div className={css.line}>
          {path.cells.map((cell, i) => <span key={i}>{i ? ' → ' : ''}{coord(cell, draft.width)}</span>)}
        </div>}
        <details className={css.notes}>
          <summary>Route details</summary>
          <p>{example ? F.demo : F.run} {F.costs}</p>
          {count > 0 && <p>Save keeps reusable charges when possible. Spend lets the route use them to reach your goal.</p>}
          {tracking.live && <p>Changing floors manually pauses tracking. Open Receptacle, Collectibles or Operator for a few seconds to sync.</p>}
        </details>
      </div>
    </div>
    {tracking.auto && tracking.live && tracking.candidates.length > 0 &&
      <p className={css.warning}>Review uncertain matches in Scan inventory. Clear matches save automatically.</p>}
    {inventory && !example && <AppliedInventory inventory={inventory} draft={draft} data={data} />}
    {dialog === 'edit' && <BattleplanDialog label={name(id)} onClose={close}>
      <div className={css.stack}>
        <div className={css.row}>
          {here !== id && <button className="btn" onClick={() => set('current')}>{F.mark}</button>}
          {bossFloor ? <button className="btn" onClick={() => set(node?.id === 'BATTLE_BOSS' ? 'unknown' : 'BATTLE_BOSS')}>
            {node?.id === 'BATTLE_BOSS' ? F.removeBoss : F.markBoss}
          </button> : <button className="btn" onClick={() => set('exit')}>{draft.exits.includes(id) ? F.removeExit : F.markExit}</button>}
        </div>
        <Connections draft={draft} id={id} change={other => save(toggleEdge(draft, id, other))} />
        <p className="hint">{F.linkHelp}</p>
        <div className={css.row}>
          <strong>{F.kind}</strong>
          <button className="btn ghost btn-sm" onClick={() => set('unknown')}>{F.remove}</button>
          <button className="btn primary btn-sm" onClick={close}>{F.done}</button>
        </div>
        <div className={css.palette}>
          {guide.nodes.filter(n => n.id !== 'FINAL' && n.id !== 'BATTLE_BOSS' && (!bossFloor || n.id !== 'EVACUATE')).map(n =>
            <button className={`btn-bare ${css.pick}`} key={n.id} aria-pressed={node === n} onClick={() => set(n.id)}>
              {n.icon && <ContentImg src={n.icon} width={46} height={46} alt="" />}{n.name.en}
            </button>)}
        </div>
      </div>
    </BattleplanDialog>}
    {inventory && tracking.inventory !== undefined && <FloorInventory auto={tracking.auto} session={tracking.inventory} candidates={tracking.candidates} inventory={inventory}
      route={route} draft={draft} data={data} close={tracking.closeInventory} save={save} stop={tracking.stop} />}
    {dialog === 'items' && <BattleplanDialog label={F.parts} onClose={close} headerAction={<button className="btn primary" onClick={() => {
      if (draft.checkCharges) save(confirmCharges(draft));
      close();
    }}>{draft.checkCharges ? F.confirmItems : F.done}</button>}>
      <div className={css.stack}>
        <p>{F.itemHelp}</p>
        {draft.checkCharges && <p className={css.warning}>{F.check}</p>}
        {data.artifacts.map(item => <div className={css.item} key={item.id}>
          {item.icon && <ContentImg src={item.icon} width={44} height={44} alt="" />}
          <div><strong>{item.name}</strong><p className="hint">{item.description}</p>
            {draft.unknownUses?.includes(item.id) && <button className="btn btn-sm" onClick={() => save(setCharges(draft, item.id, 0))}>{F.unknown} · {F.clearItem}</button>}
          </div>
          <Counter label={item.name + ' · ' + F.itemCount} max={chargeLimit(item)} value={draft.unknownUses?.includes(item.id) ? '' : draft.uses[item.id] ?? 0}
            change={n => save(setCharges(draft, item.id, n))} />
        </div>)}
      </div>
    </BattleplanDialog>}
    {openStage && dialog === 'stage' && <BattleplanDialog label={F.stage} onClose={close}>
      <div className={css.stack}>
        <p>{F.stageHint}</p>
        {operations.map(stage => <button key={stage.id} className="btn" onClick={() => { close(); openStage(stage); }}>{stage.name} ↗</button>)}
      </div>
    </BattleplanDialog>}
    {dialog === 'moves' && <BattleplanDialog label={F.other} onClose={close}>
      <div className={css.stack}>
        {plan.moves.map(step => <button key={step.to + '-' + step.artifact} className="btn"
          disabled={draft.energy < step.energy} onClick={() => move(step)}>{name(step.to)} · {cost(step)}</button>)}
      </div>
    </BattleplanDialog>}
  </>;
}
