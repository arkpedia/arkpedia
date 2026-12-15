import type { GetStaticProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useRef } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import GameIcon, { hasGameIcon } from '../components/GameIcon';
import RecordFilters from '../components/RecordFilters';
import PageHeader from '@/components/ui/PageHeader';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { gridArrows } from '@/lib/ui/gridArrows';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { defaults, formatStat } from '../lib/operators';
import { readReference, type Weapon } from '../lib/reference';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { filterValues } from '@/lib/operators/rosterFilters';
import { foldForSearch } from '@/lib/search/searchNormalize';
import styles from '../components/Operators.module.css';

interface Props { weapons: Weapon[] }
export const getStaticProps: GetStaticProps<Props> = () => {
  const reference = readReference();
  if (!reference?.weapons.length) return { notFound: true };
  return { props: { weapons: reference.weapons.map(w => ({ ...w, image: encodeAssetPath(w.image) })) } };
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
          <span className={styles.fact}><GameIcon kind="weapon" value={weapon.type} />{weapon.type}</span>
          <dl className={styles.attack}>
            <div><dt>ATK · Lv 1</dt><dd>{formatStat(weapon.baseAtk)}</dd></div>
            <div><dt>ATK · Lv {weapon.maxLevel}</dt><dd>{formatStat(weapon.maxAtk)}</dd></div>
          </dl>
        </div>
      </div>
      <h3>Skills · Rank 1</h3>
      {weapon.skills.map((skill, i) => <section key={i} className={styles.effect}>
        <h3 className="entity-title entity-title-xs entity-title-name">{skill.name}</h3>
        <p>{skill.description}</p>
      </section>)}
      {weapon.description && <p className={styles.description}>{weapon.description}</p>}
      <Link prefetch={false} className="ghost" href={`/operators?type=${encodeURIComponent(weapon.type)}`}>Compatible operators</Link>
    </div>
  </ImportDialog>;
}

export default function Weapons({ weapons }: Props) {
  const router = useRouter();
  const openedHere = useRef(false);
  const [filters, update] = useQueryRecord(defaults);
  const hold = useSwitchHold('weapons');
  const rarities = filterValues(filters.rarity);
  const types = filterValues(filters.type);
  const term = foldForSearch(filters.q);
  const filtered = weapons.filter(weapon =>
    (!types.length || types.includes(weapon.type)) &&
    (!rarities.length || rarities.includes(String(weapon.rarity))) &&
    (!term || foldForSearch(weapon.name).includes(term) || weapon.skills.some(skill => foldForSearch(skill.name).includes(term)))
  ).sort((a, b) => {
    const score = filters.sort === 'maxAtk' ? b.maxAtk - a.maxAtk : filters.sort === 'name' ? 0 : b.rarity - a.rarity;
    return score || a.name.localeCompare(b.name, 'en');
  });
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
    {/* The lede: the live count and the operators who carry these (roster.css lays it out). */}
    <PageHeader slim eyebrow="Endfield Industries // Equipment" title="Weapons" sub={<>
      <span className="roster-lede-count">
        <span role="status">{filtered.length} {filtered.length === 1 ? 'weapon' : 'weapons'}</span>
        <span aria-hidden="true">{weapons.length} weapons</span>
      </span>
      <span className="roster-lede-links"><span><Link prefetch={false} href="/operators">Operators</Link></span></span>
    </>} stickyActions actions={
      <RecordFilters subject="Weapon" hold={hold} filters={filters} update={update} sorts={sorts} groups={[
        { key: 'rarity', label: 'Rarity', values: [...new Set(weapons.map(w => String(w.rarity)))].sort().reverse() },
        { key: 'type', label: 'Weapon type', values: [...new Set(weapons.map(w => w.type))].sort() },
      ]} />
    } />
    <main id="main">
      <div ref={hold.ref} style={hold.style}>
        {item && !selected && <p className="notice">This weapon is unavailable. <button type="button" className="ghost" onClick={close}>Dismiss</button></p>}
        {!filtered.length ? <div className="waiting-box">
          <h2>No matching weapons</h2>
          <button className="ghost" type="button" onClick={() => update(defaults)}>Clear search and filters</button>
        </div> : <div className="grid roster-grid">
          {filtered.map((weapon, index) => <Link key={weapon.id} className={`card roster-card ${styles.tile}`} prefetch={false} scroll={false} shallow
            href={{ pathname: '/weapons', query: { ...query, item: weapon.id } }} aria-haspopup="dialog"
            onNavigate={() => { openedHere.current = true; }} onKeyDown={event => gridArrows(event, index)}>
            <div className={`avatar tier-${weapon.rarity} ${styles.equipment}`}>
              <ContentImg alreadyPinned src={weapon.image} alt="" width={200} height={200} />
              {/* The weapon type's mark, as the operators' class mark (roster.css). */}
              {hasGameIcon('weapon', weapon.type) && <span className="roster-class-mark">
                <GameIcon kind="weapon" value={weapon.type} />
                <span className="roster-class-mark-label" aria-hidden="true">{weapon.type}</span>
              </span>}
            </div>
            <p className={`op-name ${styles.title}`}>{weapon.name}</p>
            <p className="hint roster-class-branch"><Rarity n={rarityLevel(weapon.rarity)} />
              <span className={styles.fact}><GameIcon kind="weapon" value={weapon.type} />{weapon.type}</span>
            </p>
            <p className="hint">Max ATK {formatStat(weapon.maxAtk)}</p>
          </Link>)}
        </div>}
      </div>
      {selected && <WeaponDetails weapon={selected} close={close} />}
    </main>
  </>;
}
