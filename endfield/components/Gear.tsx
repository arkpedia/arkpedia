import { useMemo, useState } from 'react';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { SITE_EDITION } from '@/lib/edition/editions';
import GameArt from './GameArt';
import type { Gear, GearSet } from '../lib/build';
import type { Equipment } from '../lib/pageData';
import { amount, defaults, gearIndex, findGear, lineTypes, types, type Filters } from '../lib/gear';
import styles from './Gear.module.css';

const labels = {
  all: 'All gear', main: 'Main stat', sub: 'Substat', bonus: 'Bonus effect', set: 'Gear set', none: 'No set',
  search: 'Search gear or effects', clear: 'Clear filters', empty: 'No matching gear', artifice: 'Artificing',
  results: (n: number) => n + ' matching pieces', level: 'Lv', def: 'DEF',
};

// The development preview stages the images independently of the public asset pin.
export function EquipmentArt({ src, size = 76 }: { src: string; size?: number }) {
  const [failed, setFailed] = useState('');
  if (!src || failed === src) return null;
  const local = process.env.NODE_ENV === 'development' && SITE_EDITION !== 'endfield';
  return <GameArt src={local ? '/.cache' + src : src} width={size} height={size} alt=""
    onError={() => setFailed(src)} ref={img => { if (img?.complete && !img.naturalWidth) setFailed(src); }} />;
}

export function GearName({ item, set }: { item: Gear; set?: GearSet }) {
  return <span className={styles.identity}>
    <EquipmentArt key={item.id} src={item.image} />
    <span className={styles.label}>
      <span className={styles.meta}>{item.type} · {labels.level} {item.level} <Rarity n={rarityLevel(item.rarity)} /></span>
      <strong className="entity-title entity-title-sm">{item.name}</strong>
      <span className={styles.meta}>{labels.def} {item.def}{set && <> · {set.name}</>}</span>
    </span>
  </span>;
}

export function Lines({ item, ranks = [] }: { item: Gear; ranks?: number[] }) {
  return <span className={styles.lines}>
    {item.stats.map((stat, i) => <span key={stat.id}>
      <span>{stat.name}</span><b data-up={!!ranks[i]}>{amount(stat, ranks[i])}</b>
    </span>)}
  </span>;
}

export function Artifice({ item, ranks, change }: { item: Gear; ranks: number[]; change: (next: number[]) => void }) {
  return <div className={styles.artifice}>
    {item.stats.map((stat, i) => <div key={stat.id}>
      <span>{stat.name} <b>{amount(stat, ranks[i])}</b></span>
      {stat.values.length > 1 && <div role="group" aria-label={stat.name + ' ' + labels.artifice}>
        {stat.values.map((_, rank) => <button key={rank} type="button" className="filter-chip"
          aria-pressed={rank === (ranks[i] || 0)} aria-label={stat.name + ' +' + rank}
          title={amount(stat, rank)} onClick={() => change(item.stats.map((_s, j) => i === j ? rank : ranks[j] || 0))}>
          {rank === 0 ? '0' : '+' + rank}
        </button>)}
      </div>}
    </div>)}
  </div>;
}

export function GearBrowser({ data, filters, update, pick, slot, equipped }: {
  data: Equipment; filters: Filters; update: (patch: Partial<Filters>) => void;
  pick: (item: Gear) => void; slot?: string; equipped?: string;
}) {
  const { gear, sets } = data;
  const hold = useSwitchHold('gear');
  const rows = useMemo(() => gearIndex(gear.filter(item => !slot || slot === item.type), sets), [gear, sets, slot]);
  const { groups, setsHere } = useMemo(() => {
    const groups = lineTypes.map((_key, index) => [...new Set(rows.flatMap(({ item }) =>
      item.stats.filter(s => s.index === index + 1).map(s => s.name)))].sort());
    const ids = new Set(rows.map(row => row.item.set));
    const setsHere = sets.filter(set => ids.has(set.id)).sort((a, b) => a.name.localeCompare(b.name))
      .map(set => ({ value: set.id, label: set.name }));
    if (ids.has('')) setsHere.push({ value: 'none', label: labels.none });
    return { groups, setsHere };
  }, [rows, sets]);
  const hits = findGear(rows, filters);
  const change = (patch: Partial<Filters>) => {
    if (!slot) hold.capture();
    update(patch);
  };
  const clear = () => change(defaults);
  return <div className={styles.browser} data-picker={!!slot}>
    <div className={styles.toolbar}>
      <div className={styles.tools}>
        <SearchInput className={styles.search} label={labels.search} placeholder={labels.search}
          value={filters.q} onChange={q => change({ q })} />
        {!slot && <div className={styles.types}>
          {['', ...types].map(type => <button key={type} type="button" className="filter-chip"
            aria-pressed={filters.type === type} onClick={() => change({ type })}>
            {type && <EquipmentArt src={'/endfield/icon/gear-' + type.toLowerCase() + '.webp'} size={22} />}
            {type || labels.all}
          </button>)}
        </div>}
        <button className="ghost" type="button" onClick={clear} disabled={!Object.values(filters).some(Boolean)}>{labels.clear}</button>
      </div>
      <div className={styles.facets}>
        <StyledSelect label={labels.set} value={filters.set} onChange={set => change({ set })}
          options={[{ value: '', label: labels.set }, ...setsHere]} menuMinWidth={220} />
        {lineTypes.map((key, index) => <StyledSelect key={key} label={labels[key]} value={filters[key]}
          onChange={value => change({ [key]: value })} menuMinWidth={205}
          options={[{ value: '', label: labels[key] }, ...groups[index].map(value => ({ value, label: value }))]} />)}
      </div>
    </div>
    <div className={styles.results} ref={hold.ref} style={hold.style}>
      <span className="visually-hidden" role="status">{labels.results(hits.length)}</span>
      {!hits.length ? <div className="waiting-box"><h2>{labels.empty}</h2><button type="button" className="ghost" onClick={clear}>{labels.clear}</button></div> :
        <div className={styles.grid}>
          {hits.map(({ item, set }) => <button type="button" key={item.id} className={`btn-bare lift ${styles.card}`}
            aria-pressed={slot ? equipped === item.id : undefined} aria-haspopup={slot ? undefined : 'dialog'} onClick={() => pick(item)}>
            <GearName item={item} set={set} />
            <Lines item={item} />
          </button>)}
        </div>}
    </div>
  </div>;
}
