import type { GetStaticProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useRef } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import RecordFilters from '../../components/RecordFilters';
import { WeaponSkills, WeaponStats, WeaponTile } from '../../components/Weapon';
import PageHeader from '@/components/ui/PageHeader';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { gridArrows } from '@/lib/ui/gridArrows';
import { defaults } from '../../lib/operators';
import { findWeapons, weaponOperatorsPath, weaponTypes } from '../../lib/weapons';
import { readWeapons, type Weapon } from '../../lib/reference';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import styles from '../../components/Operators.module.css';

interface Props { weapons: Weapon[] }
export const getStaticProps: GetStaticProps<Props> = () => {
  const weapons = readWeapons();
  return weapons.length ? { props: { weapons } } : { notFound: true };
};

const sorts = [
  { value: 'rarity', label: 'Rarity' }, { value: 'name', label: 'Name' }, { value: 'maxAtk', label: 'Max ATK' },
];

function WeaponDetails({ weapon, close }: { weapon: Weapon; close: () => void }) {
  return <ImportDialog title={weapon.name} titleSuffix={<Rarity n={rarityLevel(weapon.rarity)} />} onClose={close}>
    <div className={styles.weaponDetails}>
      <div className={styles.weaponSummary}>
        <ContentImg alreadyPinned src={weapon.image} alt="" width={150} height={150} />
        <div>
          <WeaponStats weapon={weapon} />
        </div>
      </div>
      <WeaponSkills weapon={weapon} />
      <Link prefetch={false} className="ghost" href={weaponOperatorsPath(weapon.id)}>Compatible operators</Link>
    </div>
  </ImportDialog>;
}

export default function Weapons({ weapons }: Props) {
  const router = useRouter();
  const openedHere = useRef(false);
  const [filters, update] = useQueryRecord(defaults);
  const hold = useSwitchHold('weapons');
  const filtered = findWeapons(weapons, filters);
  const query = Object.fromEntries(Object.entries(filters).filter(([key, value]) => value !== defaults[key as keyof typeof defaults]));
  const item = router.query.item;
  const selected = weapons.find(weapon => weapon.id === item);
  function close() {
    if (openedHere.current) router.back();
    else void router.replace({ pathname: '/weapons', query }, undefined, { shallow: true, scroll: false });
    openedHere.current = false;
  }
  return <>
    <Head><title>{`${selected ? selected.name + ' | ' : ''}Weapons | Endfield | Arkpedia`}</title></Head>
    <PageHeader slim eyebrow="Endfield Industries // Equipment" title="Weapons" stickyActions actions={
      <RecordFilters subject="Weapon" hold={hold} filters={filters} update={update} sorts={sorts} groups={[
        { key: 'rarity', label: 'Rarity', values: [...new Set(weapons.map(w => String(w.rarity)))].sort().reverse() },
        { key: 'type', label: 'Weapon type', values: weaponTypes(weapons) },
      ]} />
    } />
    <main id="main">
      <div ref={hold.ref} style={hold.style}>
        <span className="visually-hidden" role="status">{filtered.length} matching weapons</span>
        {item && !selected && <p className="notice notice-action"><span>This weapon is unavailable.</span><button type="button" className="ghost" onClick={close}>Dismiss</button></p>}
        {!filtered.length ? <div className="waiting-box">
          <h2>No matching weapons</h2>
          <button className="ghost" type="button" onClick={() => update(defaults)}>Clear search and filters</button>
        </div> : <div className="grid roster-grid">
          {filtered.map((weapon, index) => <Link key={weapon.id} className={`card roster-card rise-in ${styles.tile}`} prefetch={false} scroll={false} shallow
            href={{ pathname: '/weapons', query: { ...query, item: weapon.id } }} aria-haspopup="dialog"
            onNavigate={() => { openedHere.current = true; }} onKeyDown={event => gridArrows(event, index)}>
            <WeaponTile weapon={weapon} />
          </Link>)}
        </div>}
      </div>
      {selected && <WeaponDetails weapon={selected} close={close} />}
    </main>
  </>;
}
