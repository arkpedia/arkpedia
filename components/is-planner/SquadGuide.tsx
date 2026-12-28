import { useState } from 'react';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { ContentImg } from '@/components/content/ContentImage';
import { recruitment, type SquadOperator } from '@/lib/is-planner/squad';
import MapIcon from './MapIcon';
import { guides } from '@/lib/is-planner/guideNotes';
import { guideContext, GuideTiers, Starters } from './CommunityAdvice';
import { openings } from '@/lib/is-planner/advice';
import { LiveAdvice, OfferComparison, type AdviceProps } from './OfferComparison';
import { RunGuide } from './RunGuide';
import css from './FloorMap.module.css';

export function SquadPicker({ operators, selected, toggle, detected = [] }: {
  operators: SquadOperator[]; selected: string[]; detected?: string[]; toggle: (id: string) => void;
}) {
  const [search, filter] = useState('');
  const query = search.trim().toLowerCase();
  const matches = operators.filter(op => query ? op.name.toLowerCase().includes(query) :
    selected.includes(op.id) || detected.includes(op.id));
  return <>
    <SearchInput label="Find an operator" placeholder="Find an operator" value={search} onChange={filter} />
    {matches.slice(0, 40).map(op => <button key={op.id} className={`btn-bare ${css.pick} ${css.collectible}`}
      aria-pressed={selected.includes(op.id)} onClick={() => toggle(op.id)}>
      {op.icon && <ContentImg src={op.icon} width={36} height={36} alt="" />}
      <span>{op.name} · {op.profession} {detected.includes(op.id) && <span className={css.relevant}>Detected</span>}</span>
      <b>{selected.includes(op.id) ? '✓' : '+'}</b>
    </button>)}
    {query && !matches.length && <p>No matching operator.</p>}
    {matches.length > 40 && <p>Showing 40 matches. Refine your search.</p>}
  </>;
}

const tabs = ['Recruit', 'Rewards', 'Shop', 'Encounters', 'Bosses', 'Routes'] as const;
type Tab = typeof tabs[number];

export function SquadGuide(props: AdviceProps) {
  const { inventory, route, guide } = props;
  const { advice } = inventory;
  const squad = advice?.squads.find(row => row.id === advice.squad);
  const [tab, selectTab] = useState<Tab>('Recruit');
  const { operators = [], recruited = [], setRecruited } = inventory;
  const [open, show] = useState(false);
  const [voucher, select] = useState('');
  const options = ['', ...new Set(operators.map(op => op.profession).sort())].map(value => ({ value, label: value || 'Any' }));
  const context = guideContext(inventory, props.floor, route?.ending.id);
  const suggestions = recruitment(operators, recruited, voucher, context).slice(0, 3);
  const launch = (target: Tab) => { selectTab(target); show(true); };
  return <>
    <div className={css.guideBar} role="group" aria-label="Run tools">
      <button className="btn-bare" aria-haspopup="dialog" aria-label={'Squad & recruitment · ' + recruited.length}
        onClick={() => launch('Recruit')}><MapIcon name="squad" />Squad<span> &amp; recruitment</span><b>{recruited.length}</b></button>
      {advice && <>
        <button className="btn-bare" aria-haspopup="dialog" aria-label="Rewards & shop" onClick={() => launch(props.offers?.mode === 'Shop' ? 'Shop' : 'Rewards')}><MapIcon name="rewards" />Rewards<span> &amp; shop</span></button>
        <button className="btn-bare" aria-haspopup="dialog" onClick={() => launch('Encounters')}><MapIcon name="guide" />Run guide</button>
      </>}
    </div>
    {!advice && !open && <LiveAdvice {...props} />}
    {open && <BattleplanDialog label={tab === 'Recruit' ? 'Squad & recruitment' : 'Run guide'} onClose={() => show(false)}>
      <div className={`${css.stack} ${css.guideBody}`}>
        {advice && <SegmentedControl label="Guide section" className={`${css.scanModes} ${css.sectionTabs}`}
          options={tabs.map(value => ({ value, label: value }))} value={tab} onChange={selectTab} />}
        <details className={css.notes}>
          <summary>Sources · community guides and game data</summary>
          <p>Offline selection checked 28 Dec 2026. Arkpedia summarizes player guides as Priority, Consider or Pass. Cross-region means multiple regions support a choice. Mixed means the guides disagree. Neither measures a win rate.</p>
          <p>Eligibility, budget and ending items take precedence. Team fit and synergies sort each tier. Mixed and uncovered choices use Arkpedia estimates. Set Difficulty, Ending and Starting squad for specific guides. Any leaves those filters unset.</p>
          <p>EN game data supplies voucher sets, difficulty effects and item descriptions. Role coverage and boss plans are Arkpedia estimates.</p>
          {Object.values(guides).map(source => <p key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.region} · {source.title} ↗</a></p>)}
        </details>
        {route && <p className={route.conflict ? css.warning : css.relevant}>
          {route.ending.name} · {route.conflict ? 'Route blocked by an owned collectible.' : route.next?.title ?? 'Required steps complete.'}
        </p>}
        {tab === 'Recruit' ? <>
        {advice && <>
          <label className={css.squad}>Starting squad
            <select value={advice.squad} onChange={e => advice.setSquad(e.target.value)}>
              <option value="">Choose a squad</option>
              {advice.squads.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          </label>
          {squad ? <p>{squad.description}</p> : !recruited.length && !route && <p>Arkpedia tip · {guide.beginner[0]?.tip}</p>}
          <details className={css.offer}>
            <summary>Starting vouchers · EN game data</summary>
            {openings.map(set => <div key={set.name}>
              <strong>{set.name}</strong>
              <p>{set.classes.length ? set.classes.join(' · ') : 'Three random vouchers with one guaranteed 5★ temporary recruit.'}</p>
            </div>)}
          </details>
          <Starters inventory={inventory} />
        </>}
        <strong>Recruitment voucher</strong>
        <SegmentedControl label="Recruitment voucher" className={`${css.scanModes} ${css.vouchers}`} options={options} value={voucher} onChange={select} />
        <GuideTiers props={props} mode={tab} voucher={voucher} />
        <OfferComparison {...props} key={voucher} mode="Recruit" voucher={voucher} />
        <h3 className="section-title">Roster gaps · guide picks first</h3>
        {suggestions.map(({ need, reason, picks, covered }) => <div className={css.stack} key={need}>
          <strong>{need} · {covered ? 'Backup' : 'Gap'}</strong>
          <p>{reason}</p>
          <div className={css.row}>{picks.map(op => <span key={op.id} className={css.item}>
            {op.icon && <ContentImg src={op.icon} width={30} height={30} alt="" />}
            {op.name} · {op.rarity}★ {op.profession}
          </span>)}</div>
        </div>)}
        {!suggestions.length && <p>No additional picks on this shortlist. Try another voucher.</p>}
        <h3 className="section-title">Recruited · {recruited.length}</h3>
        <p>Select a name to add or remove it immediately. Only include operators in this run.</p>
        <SquadPicker operators={operators} selected={recruited} toggle={id => setRecruited?.(recruited.includes(id)
          ? recruited.filter(key => key !== id) : [...recruited, id])} />
        </> : tab === 'Rewards' || tab === 'Shop' ?
          <><GuideTiers props={props} mode={tab} /><OfferComparison {...props} mode={tab} key={tab} /></> :
          <RunGuide {...props} key={tab} tab={tab} />}
      </div>
    </BattleplanDialog>}
  </>;
}
