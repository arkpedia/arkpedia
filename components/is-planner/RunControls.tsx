import type { RouteStatus } from '@/lib/is-planner/guide';
import { routeLabel } from './RouteTracker';
import { GUIDE } from './guideStrings';
import { useState } from 'react';
import Link from 'next/link';
import { ContentImg } from '@/components/content/ContentImage';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { minDifficulty } from '@/lib/is-planner/stages';
import SearchInput from '@/components/ui/SearchInput';
import type { RunData, RunItem, RunState } from '@/lib/is-planner/runTypes';
import type { StageBook, Stage } from '@/lib/is-planner/stageTypes';
import { allowedSquads, allowedOptions, selectedOptions, automaticArtifact } from '@/lib/is-planner/runs';
import { TEXT } from './strings';
import styles from './Planner.module.css';
import { RUN_TEXT as T } from './runStrings';
import controls from './RunControls.module.css';

interface Props {
  run: RunData;
  state: RunState;
  difficulty: number;
  change: (state: RunState) => void;
  close: () => void;
}

// These mechanic IDs use separate in-game galleries from collectible artwork.
// The four directional Catching Wind coins share the same coin picture.
function mechanicIcon(id: string) {
  const art = '/content-art/integrated-strategies/';
  if (id.startsWith('rogue_1_capsule_')) return art + 'topics/rogue_1/capsule/' + id + '.webp';
  if (id.startsWith('rogue_3_chaos_')) return art + 'topics/rogue_3/misc/pic_' + id.replace(/_a$/, '') + '.webp';
  if (id.startsWith('rogue_4_disaster_')) return art + 'topics/rogue_4/misc/' + id.replace(/_[abc]$/, '') + '.webp';
  if (id.startsWith('rogue_4_fragment_F_')) return art + 'itempic/' + id.toLowerCase() + '.webp';
  if (id.startsWith('rogue_5_copper_buff_')) {
    const coin = id.replace('_buff', '').replace(/_a$/, '').replace(/_E_2[012]$/, '_E_19');
    return art + 'itempic/' + coin.toLowerCase() + '.webp';
  }
}

function Item({ item, ingots, automatic, selected }: { item: RunItem; selected?: boolean; ingots?: number; automatic?: boolean }) {
  const icon = item.icon || mechanicIcon(item.id);
  const status = item.aspdPerFiveIngots ? (ingots == null ? T.enterIngots : T.calculated)
    : !item.effects?.length ? T.reference : item.partial || item.requiresFloor ? T.partial : T.calculated;
  return <span className={styles.item}>
    {icon && <ContentImg src={icon} width={46} height={46} alt="" />}
    <span>
      <span className={controls.heading}>
        <strong>{selected && <span aria-hidden="true">✓ </span>}{item.name}</strong>
        {!('options' in item) && <small className={controls.status}>{automatic ? T.includes : status}</small>}
      </span>
      <span>{item.description}</span>
    </span>
  </span>;
}

const includes = (value: string, query: string) => value.toLowerCase().includes(query.trim().toLowerCase());
const matches = (item: RunItem, query: string) => includes(item.name + ' ' + item.description, query);
const toggle = (ids: string[], id: string) => ids.includes(id) ? ids.filter(v => v !== id) : [...ids, id];

interface PickerProps {
  options: RunItem[];
  initialId?: string;
  chosen: string[];
  multiple: boolean;
  update: (ids: string[]) => void;
  description?: string;
  ingots?: number;
  onIngots?: (count?: number) => void;
  automatic?: string;
  route?: RouteStatus;
}

function Picker({ options, initialId, chosen, multiple, update, description, ingots, onIngots, automatic, route }: PickerProps) {
  const [query, search] = useState(() => options.find(item => item.id === initialId)?.name ?? '');
  const [selected, filter] = useState(false);
  const [routeOnly, filterRoute] = useState(false);
  const routeItems = route?.steps.flatMap(step => step.items.map(item => item.id));
  const items = options.filter(item => (!routeOnly || routeItems?.includes(item.id)) && (!selected || chosen.includes(item.id)) && matches(item, query));
  // Keep the linked item first even when another artifact mentions it in its effect.
  const target = items.findIndex(item => item.id === initialId && item.name === query);
  if (target > 0) items.unshift(...items.splice(target, 1));
  const pick = (id: string) => {
    if (id === automatic) return;
    const next = multiple ? toggle(chosen, id) : chosen.includes(id) ? [] : [id];
    if (!next.length) filter(false);
    update(next);
  };
  const hasSearch = options.length > 6;
  return <>
    {description && <p className={controls.help}>{description}</p>}
    <div className={controls.tools}>
      {hasSearch && <SearchInput label={TEXT.search} placeholder={TEXT.search} value={query} onChange={search}
        onKeyDown={event => {
          if (event.key === 'Enter' && items.length === 1) pick(items[0].id);
        }} />}
      {onIngots && options.some(item => item.aspdPerFiveIngots && chosen.includes(item.id)) &&
        <label className={styles.ingots}>{TEXT.ingots}
          <input type="number" min={0} max={9999} step={1} value={ingots ?? ''} placeholder="0"
            onChange={e => onIngots(e.target.value ? Math.min(9999, Math.max(0, Math.trunc(e.target.valueAsNumber))) : undefined)} />
        </label>}
      {!!routeItems?.length && <button className="btn btn-sm" aria-pressed={routeOnly}
        onClick={() => { filterRoute(!routeOnly); filter(false); search(''); }}>{GUIDE.route}</button>}
      {hasSearch && <button className="btn btn-sm" aria-pressed={selected} disabled={!chosen.length}
        onClick={() => { filter(!selected); filterRoute(false); search(''); }}>
        {selected ? T.all : TEXT.selected} · {chosen.length}
      </button>}
      <button className="btn btn-sm ghost" disabled={!chosen.length} onClick={() => {
        update([]); filter(false);
      }}>{TEXT.clear}</button>
    </div>
    {route?.conflict && <strong className={controls.warning} role="status">
      {options.find(item => item.id === route.conflict?.id)?.name} · {GUIDE.conflict} {route.ending.name}
    </strong>}
    <div className={`${styles.items} ${controls.results}`} key={query + selected + routeOnly}>
      {!items.length && <p className="hint">{TEXT.noResults}</p>}
      {items.map(item => <button key={item.id} className={`btn-bare ${styles.pick} ${controls.choice}`}
        disabled={item.id === automatic} aria-pressed={item.id === automatic || chosen.includes(item.id)}
        onClick={() => pick(item.id)}>
        {route && routeLabel(route, item.id, chosen.includes(item.id))}
        <Item item={item} selected={item.id === automatic || chosen.includes(item.id)} ingots={ingots} automatic={item.id === automatic} />
      </button>)}
    </div>
  </>;
}

export function Settings({ run, state, change, close, difficulty }: Props) {
  const [tab, choose] = useState('squad');
  const groups = [
    { id: 'squad', name: TEXT.bonus, description: T.squadHelp, multiple: false,
      options: allowedSquads(run, difficulty), chosen: state.squad ? [state.squad] : [],
      update: (ids: string[]) => change({ ...state, squad: ids[0] ?? '' }) },
    ...run.mechanics.map(control => {
      const choices = (ids: string[]) => selectedOptions(control, ids, difficulty).map(item => item.id);
      return {
        id: control.id, name: control.name, description: control.description, multiple: !!control.multiple,
        options: allowedOptions(control, difficulty), chosen: choices(state.choices[control.id] ?? []),
        update: (ids: string[]) => change({ ...state, choices: { ...state.choices, [control.id]: choices(ids) } }),
      };
    }),
  ];
  const id = 'is-settings-' + run.season;
  return <BattleplanDialog wide label={TEXT.setting} onClose={close} className={controls.picker}
    headerAction={<button className="btn primary" onClick={close}>{TEXT.apply}</button>}>
    <Tabs label={TEXT.setting} id={id} className={controls.tabs} value={tab} onChange={choose}
      options={groups.map(group => ({ value: group.id, label: group.name, count: group.chosen.length || undefined }))} />
    {groups.map(group => <section key={group.id} {...tabPanelProps(id, group.id)} hidden={tab !== group.id}
      className={controls.panel}>
      {tab === group.id && <Picker {...group} />}
    </section>)}
  </BattleplanDialog>;
}

export function Artifacts({ run, state, change, close, difficulty, initialId, route }: Props & { initialId?: string; route?: RouteStatus }) {
  const automatic = automaticArtifact(run.season, difficulty);
  return <BattleplanDialog wide label={TEXT.artifacts} onClose={close} className={controls.picker}
    headerAction={<button className="btn primary" onClick={close}>{TEXT.apply}</button>}>
    <section className={controls.panel}>
      <Picker route={route} initialId={initialId} options={run.artifacts} chosen={state.artifacts} multiple automatic={automatic}
        update={artifacts => change({ ...state, artifacts })}
        ingots={state.ingots} onIngots={ingots => change({ ...state, ingots })} />
    </section>
  </BattleplanDialog>;
}

export function Archive({ book, run, difficulty, open }: { difficulty: number; book: StageBook; run: RunData; open: (stage: Stage) => void }) {
  const [query, search] = useState('');
  const tabs = [TEXT.stages, TEXT.artifacts, TEXT.bonus, ...(run.mechanics.length ? [TEXT.mechanics] : [])];
  const [tab, choose] = useState(0);
  const rows = tab === 1 ? run.artifacts : tab === 2 ? run.squads : run.mechanics.flatMap(control => [control, ...control.options]);
  const items = rows.filter(item => matches(item, query));
  const stages = book.stages.filter(stage => includes(stage.name, query));
  return <section className={styles.stack}>
    <div className={styles.row}>
      <h2 className="section-title">{TEXT.archive}</h2>
      {book.season !== 1 && <Link className="btn ghost" href={`/stages/content/rogue_${book.season - 1}`}>{TEXT.fullArchive} ↗</Link>}
    </div>
    <div className={styles.row}>
      {tabs.map((name, index) => <button className="btn" aria-pressed={tab === index} key={name}
        onClick={() => { choose(index); search(''); }}>{name}</button>)}
      <SearchInput label={TEXT.search} placeholder={tab ? TEXT.search : TEXT.stageSearch} value={query} onChange={search} />
    </div>
    {!(tab ? items : stages).length && <p className="hint">{TEXT.noResults}</p>}
    <div className={styles.items}>
      {!tab ? stages.map(stage => {
        const required = minDifficulty(stage);
        const locked = required != null && difficulty < required;
        return <button className={`btn-bare ${styles.pick} ${controls.locked}`} key={stage.id}
          disabled={locked} onClick={() => open(stage)}>
          <strong>{stage.name}</strong><span className="hint">{stage.kind} · {stage.floors.join(' / ')}</span>
          {locked && <small>{T.requires} {book.difficulties.find(row => row.level === required)?.name ?? required}</small>}
        </button>;
      }) : items.map(item => <Item key={item.id} item={item} />)}
    </div>
  </section>;
}
