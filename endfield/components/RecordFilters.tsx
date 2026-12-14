import FilterSheet, { INLINE_RESET, type ActiveFilter } from '@/components/ui/FilterSheet';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { defaults } from '../lib/operators';
import { filterValues, toggleFilter } from '@/lib/operators/rosterFilters';
import GameIcon from './GameIcon';
import styles from './Operators.module.css';

interface Group {
  key: 'class' | 'rarity' | 'element' | 'type' | 'role';
  label: string;
  values: string[];
  dropdown?: boolean;
}

interface Props {
  subject: 'Operator' | 'Weapon';
  groups: Group[];
  sorts: { value: string; label: string }[];
  filters: typeof defaults;
  update: (patch: Partial<typeof defaults>) => void;
  hold: { capture: () => void };
}

export default function RecordFilters({ subject, groups, filters, update, sorts, hold }: Props) {
  const active: ActiveFilter[] = groups.flatMap(({ key }) => filterValues(filters[key]).map(value => ({
    key: key + value, label: key === 'rarity' ? value + '★' : value,
    remove: () => update({ [key]: toggleFilter(filters[key], value) }),
  })));
  if (filters.sort !== defaults.sort) active.push({
    key: 'sort', label: `Sort by ${sorts.find(s => s.value === filters.sort)?.label ?? 'rarity'}`,
    remove: () => update({ sort: defaults.sort }),
  });
  const reset = () => update({ ...defaults, q: filters.q });
  return <div role="search" aria-label={`${subject} filters`} className={`roster-controls operator-roster-controls ${styles.toolbar}`}>
    <SearchInput className="roster-search" label={`Search ${subject.toLowerCase()}s or skills`} placeholder="Name or skill"
      value={filters.q} onChange={q => update({ q })} />
    <FilterSheet active={active} hold={hold} controlsClassName="roster-controls" onReset={reset} controls={<>
      {groups.map(({ key, label, values, dropdown }) => {
        if (!values.length) return null;
        const selected = filterValues(filters[key]);
        if (dropdown) return <StyledSelect multiple key={key} label={label} className="roster-sort-picker"
          options={values.map(value => ({ value, label: value }))} placeholder={`All ${label.toLowerCase()}s`}
          value={selected} onChange={next => update({ [key]: next.join(',') || 'all' })} />;
        const icon = key === 'class' ? 'profession' : key === 'type' ? 'weapon' : key === 'element' ? 'element' : null;
        return <div className="roster-button-group" role="group" aria-label={label} key={key}>
          {values.map(value => <button key={value} className="filter-chip" type="button"
            aria-pressed={selected.includes(value)} onClick={() => update({ [key]: toggleFilter(filters[key], value) })}>
            {icon && <GameIcon kind={icon} value={value} />}
            {value}{key === 'rarity' && '★'}
          </button>)}
        </div>;
      })}
      <StyledSelect label="Sort by" options={sorts} value={filters.sort} className="roster-sort-picker"
        renderValue={option => `Sort by ${option.label}`} onChange={sort => update({ sort })} />
      <button className={`ghost ${INLINE_RESET}`} type="button" onClick={reset} disabled={!active.length}>Reset</button>
    </>} />
  </div>;
}
