import { useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import SearchInput from '@/components/ui/SearchInput';
import NumberInput from '@/components/ui/NumberInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { foldForSearch } from '@/lib/search/searchNormalize';
import type { BuildData } from '../lib/build';
import type { OperatorBuildProps } from '../lib/pageData';
import { defaults } from '../lib/gear';
import { GearBrowser } from './Gear';
import GameCard from './GameCard';
import { PotentialIcon } from './BuildIcon';
import GameArt from './GameArt';
import styles from './OperatorBuild.module.css';

export const labels = {
  operator: 'Operator', weapon: 'Weapon', search: 'Search', level: 'Level', potential: 'Potential',
  remove: 'Unequip', choose: 'Select', none: 'No matches',
};

export function Level({ label, value, change, max = 90 }: { label: string; value: number; change: (n: number) => void; max?: number }) {
  return <div className={styles.level}>
    <label>{label}<NumberInput className="number-input" value={value} min={1} max={max}
      onChange={e => change(Math.max(1, Math.min(max, Math.round(e.currentTarget.valueAsNumber))))} /></label>
    <input type="range" min={1} max={max} value={value} onChange={e => change(e.target.valueAsNumber)} aria-label={label} />
  </div>;
}

function potentialLabel({ value, label }: { value: string; label: string }) {
  return <span className={styles.potentialLabel}><PotentialIcon rank={Number(value)} />{label}</span>;
}

export function Progression({ subject, level, potential, setLevel, setPotential, max, potentialMax = 5 }: {
  subject: string; level: number; potential: number; setLevel: (n: number) => void; setPotential: (n: number) => void; max?: number; potentialMax?: number;
}) {
  return <div className={styles.progression}>
    <Level label={labels.level} value={level} change={setLevel} max={max} />
    <StyledSelect label={subject + ' ' + labels.potential} value={String(potential)} onChange={v => setPotential(Number(v))}
      renderOption={potentialLabel} renderValue={potentialLabel} menuMinWidth={168} align="end"
      options={Array.from({ length: 6 }, (_, i) => ({ value: String(i), label: labels.potential + ' ' + i, disabled: i > potentialMax }))} />
  </div>;
}

type Choice = OperatorBuildProps['operators'][number] | OperatorBuildProps['weapons'][number];
interface Picker {
  slot: string; active: string; close: () => void; choose: (id: string) => void;
}

export function Picker({ slot, active, close, choose, items, data }: Picker & { items?: Choice[]; data: BuildData }) {
  const [filters, update] = useState(defaults);
  const query = foldForSearch(filters.q);
  const results = items?.filter(item => foldForSearch(item.name + ' ' + item.type + ('element' in item ? ' ' + item.profession + ' ' + item.element : '')).includes(query))
    .sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name));
  return <ImportDialog title={labels.choose + ' ' + slot} onClose={close} className={styles.picker}
    actions={active && slot !== labels.operator && <button className="ghost" type="button" onClick={() => choose('')}>{labels.remove}</button>}>
    {results ? <>
      <div className={styles.lookup}>
        <SearchInput label={labels.search} placeholder={labels.search} value={filters.q} onChange={q => update({ ...filters, q })} />
      </div>
      {results.length ? <div className={styles.choices}>{results.map(item =>
        <button key={item.id} type="button" className="btn-bare lift" aria-pressed={active === item.id} aria-label={item.name} onClick={() => choose(item.id)}>
          {'element' in item ? <GameCard name={item.name} rarity={item.rarity} kind="profession" word={item.profession} element={item.element}>
            <GameArt src={item.image} width={150} height={210} alt="" />
          </GameCard> : <GameCard shape="weapon" name={item.name} rarity={item.rarity} kind="weapon" word={item.type}>
            <GameArt src={item.image} width={160} height={160} alt="" />
          </GameCard>}
        </button>)}</div> : <p role="status">{labels.none}</p>}
    </> : <GearBrowser slot={slot} data={data} filters={filters} update={patch => update({ ...filters, ...patch })}
      equipped={active} pick={({ id }) => choose(id)} />}
  </ImportDialog>;
}
