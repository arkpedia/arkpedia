import type { GetStaticProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import PageHeader from '@/components/ui/PageHeader';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import SearchInput from '@/components/ui/SearchInput';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { toggleFilter, filterValues } from '@/lib/operators/rosterFilters';
import { gridArrows } from '@/lib/ui/gridArrows';
import { useGridFlip } from '@/lib/ui/useGridFlip';
import GameIcon from '../../components/GameIcon';
import OperatorGrid from '../../components/OperatorGrid';
import RecordFilters from '../../components/RecordFilters';
import { WeaponSkills, WeaponStats, WeaponTile } from '../../components/Weapon';
import { readOperators } from '../../lib/catalogue';
import { defaults, operatorSorts, roster, summary, type OperatorSummary } from '../../lib/operators';
import { readReference, readWeapons, type Weapon } from '../../lib/reference';
import { findWeapons, weaponTypes } from '../../lib/weapons';
import styles from '../../components/WeaponOperators.module.css';

const TEXT = {
  title: 'Operators',
  head: (weapon?: Weapon) => `${weapon ? `${weapon.name} operators` : 'Compatible operators'} | Endfield | Arkpedia`,
  change: 'Change weapon',
  pick: 'Choose a weapon',
  more: 'Show skills',
  less: 'Hide skills',
  search: 'Search weapons or skills',
  searchHint: 'Name or skill',
  types: 'Weapon type',
  none: 'No matching operators',
  noWeapons: 'No matching weapons',
  clear: 'Clear search and filters',
  unavailable: 'This weapon is unavailable.',
  unchosen: 'No weapon chosen.',
};

interface Props { weapons: Weapon[]; operators: OperatorSummary[] }
export const getStaticProps: GetStaticProps<Props> = () => {
  const weapons = readWeapons();
  if (!weapons.length) return { notFound: true };
  const profiles = readReference()?.operators;
  return { props: { weapons, operators: readOperators().map(op => summary(op, profiles?.[op.id])) } };
};

/** Every weapon, to swap the one beside the operators. A pick replaces the address, so Back
 *  still leads to where the reader came from and not through each weapon tried. */
function WeaponPicker({ weapons, current, query, onPick, close }: {
  weapons: Weapon[]; current?: Weapon; query: Record<string, string>; onPick: (weapon: Weapon) => void; close: () => void;
}) {
  const [filters, setFilters] = useState({ q: '', type: 'all' });
  const found = findWeapons(weapons, { ...defaults, ...filters });
  return <ImportDialog title={TEXT.pick} className={styles.picker} onClose={close}>
    <div className={styles.pickerFilters}>
      <SearchInput className={styles.pickerSearch} label={TEXT.search} placeholder={TEXT.searchHint}
        value={filters.q} onChange={q => setFilters({ ...filters, q })} />
      <div className="roster-button-group" role="group" aria-label={TEXT.types}>
        {weaponTypes(weapons).map(type => <button key={type} type="button" className="filter-chip" aria-pressed={filterValues(filters.type).includes(type)}
          onClick={() => setFilters({ ...filters, type: toggleFilter(filters.type, type) })}>
          <GameIcon kind="weapon" value={type} />{type}
        </button>)}
      </div>
    </div>
    <div className={styles.pickerResults}>
      {found.length ? <div className={`grid roster-grid ${styles.pickerGrid}`}>
        {found.map((weapon, index) => <Link key={weapon.id} className="card roster-card" prefetch={false} replace shallow scroll={false}
          href={{ pathname: '/weapons/operators', query: { ...query, weapon: weapon.id } }} aria-current={weapon === current || undefined}
          onNavigate={() => onPick(weapon)} onKeyDown={event => gridArrows(event, index)}><WeaponTile weapon={weapon} /></Link>)}
      </div> : <div className="waiting-box">
        <h2>{TEXT.noWeapons}</h2>
        <button type="button" className="ghost" onClick={() => setFilters({ q: '', type: 'all' })}>{TEXT.clear}</button>
      </div>}
    </div>
  </ImportDialog>;
}

export default function WeaponOperators({ weapons, operators, weaponReturn }: Props & { weaponReturn: { href: string; label: string } }) {
  const router = useRouter();
  const [filters, update] = useQueryRecord(defaults);
  const hold = useSwitchHold('weapon-operators');
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(false);
  /* The address, once read. After the first paint and not in it: with no query the router calls
     itself ready at once, and the page would not match the one that was built. */
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(router.isReady), [router.isReady]);
  const swap = useRef<HTMLButtonElement>(null);
  const toSwap = useRef(false);
  const id = router.query.weapon;
  const weapon = weapons.find(entry => entry.id === id);
  /* The weapon decides the type, so a ?type= left in the address has no say here. */
  const able = operators.filter(op => op.type === weapon?.type);
  useEffect(() => {
    // Picked from the notice, whose button is gone: the keyboard goes on from the weapon.
    if (weapon && toSwap.current) { toSwap.current = false; swap.current?.focus({ preventScroll: true }); }
  }, [weapon]);
  const filtered = roster(able, { ...filters, type: 'all' });
  const grid = useRef<HTMLDivElement>(null);
  useGridFlip(grid, JSON.stringify({ ...filters, q: '', weapon: weapon?.type }));
  const query = Object.fromEntries(Object.entries(filters).filter(([key, value]) => key !== 'type' && value !== defaults[key as keyof typeof defaults]));
  function pick(next: Weapon) {
    hold.capture();
    toSwap.current = !weapon;
    setPicking(false);
    // Filters that fit nobody who can use the new weapon go, rather than leave an empty list.
    if (!roster(operators.filter(op => op.type === next.type), { ...filters, type: 'all' }).length) update(defaults);
  }
  // Everyone's until the weapon is known, so the bar keeps its rows as the page loads.
  const values = (of: (op: OperatorSummary) => string[]) => [...new Set((weapon ? able : operators).flatMap(of))].sort();
  return <>
    <Head><title>{TEXT.head(weapon)}</title></Head>
    <PageHeader slim inlineTrail back={weaponReturn} eyebrow="Endfield Industries // Compatible operators" title={TEXT.title} stickyActions actions={
      <RecordFilters subject="Operator" hold={hold} filters={{ ...filters, type: 'all' }} update={update} sorts={operatorSorts} groups={[
        { key: 'rarity', label: 'Rarity', values: values(op => [String(op.rarity)]).reverse() },
        { key: 'class', label: 'Class', values: values(op => [op.profession]) },
        { key: 'element', label: 'Element', values: values(op => [op.element]) },
        { key: 'role', label: 'Role', values: values(op => op.tags), dropdown: true },
      ]} />
    } />
    <main id="main">
      {/* Until the address is read the page cannot know the weapon; it says nothing rather than show another. */}
      {ready && !weapon && <p className="notice notice-action"><span>{id ? TEXT.unavailable : TEXT.unchosen}</span><button type="button" className="ghost" onClick={() => setPicking(true)}>{TEXT.pick}</button></p>}
      <div ref={hold.ref} style={hold.style} className={styles.split} data-waiting={!ready || undefined}>
        {weapon && <>
          <section className={styles.weapon} aria-label={weapon.name} data-open={open || undefined}>
            <button ref={swap} type="button" className={`btn-bare ${styles.swap}`} aria-haspopup="dialog" aria-label={`${TEXT.change}: ${weapon.name}`} onClick={() => setPicking(true)}>
              <span className={`${styles.art} tier-${weapon.rarity}`}><ContentImg key={weapon.id} alreadyPinned src={weapon.image} alt="" width={200} height={200} /></span>
              <span className={styles.swapLabel}>
                <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3" /></svg>
                {TEXT.change}
              </span>
            </button>
            <div className={styles.facts}>
              <h2 className="entity-title">{weapon.name} <Rarity n={rarityLevel(weapon.rarity)} /></h2>
              <WeaponStats weapon={weapon} />
            </div>
            <button type="button" className={`ghost btn-sm ${styles.more}`} aria-expanded={open} aria-controls="weapon-skills"
              onClick={() => { hold.capture(); setOpen(!open); }}>{open ? TEXT.less : TEXT.more}</button>
            <div id="weapon-skills" className={styles.skills}><WeaponSkills weapon={weapon} /></div>
          </section>
          <div className={styles.operators}>
            <span className="visually-hidden" role="status">{filtered.length} matching operators for {weapon.name}</span>
            {filtered.length ? <OperatorGrid operators={filtered} q={filters.q} sort={filters.sort} grid={grid} className={styles.grid} /> : <div className="waiting-box">
              <h2>{TEXT.none}</h2>
              <button className="ghost" type="button" onClick={() => update(defaults)}>{TEXT.clear}</button>
            </div>}
          </div>
        </>}
      </div>
      {picking && <WeaponPicker weapons={weapons} current={weapon} query={query} close={() => setPicking(false)}
        onPick={pick} />}
    </main>
  </>;
}
