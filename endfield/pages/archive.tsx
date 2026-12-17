import type { GetStaticProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useRef } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import styles from '../components/Archive.module.css';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import EndfieldMap from '../components/EndfieldMap';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import data from '@/data/endfield-tier-list.json';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { archiveSections, filterArt, interactiveMap, sectionKeys, type Artwork, type Section } from '../lib/archive';
import { operatorPath } from '../lib/operators';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';

type Props = { sections: Record<Section, Artwork[]> };

export const getStaticProps: GetStaticProps<Props> = () => {
  const operators = new Map(data.operators.map(op => [op.id, op.name]));
  const sections = {} as Props['sections'];
  for (const section of sectionKeys) {
    sections[section] = data[section].map(item => {
      const operator = 'operatorId' in item ? operators.get(item.operatorId) : null;
      return { ...item, image: encodeAssetPath(item.image), ...(operator && { operator }) };
    });
  }
  sections.patches.reverse();
  return { props: { sections } };
};

function ArtworkDialog({ item, section, items, show, close }: {
  item: Artwork; section: Section; items: Artwork[]; show: (id: string) => void; close: () => void;
}) {
  const index = items.indexOf(item);
  const step = (by: number) => show(items[(index + by + items.length) % items.length].id);
  // A cached image can decode before passive effects run. Bind the displayed item at commit.
  useClientLayoutEffect(() => {
    if (items.length < 2) return;
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return <ImportDialog title={item.name} onClose={close}
    className={`account-dialog-fit ${section === 'bosses' ? styles.portrait : styles.viewer}`}>
    <a className={styles.image} href={item.image} target="_blank" rel="noopener noreferrer"
      aria-label={`Open full-size artwork for ${item.name} in a new tab`}>
      <ContentImg alreadyPinned eager key={item.id} src={item.image} alt={item.name} />
    </a>
    <div className={styles.controls}>
      {item.inGameName && <span className="hint">In game · {item.inGameName}</span>}
      {items.length > 1 && <div className={styles.sequence}>
        <button className="ghost btn-icon" type="button" aria-label="Previous artwork" aria-keyshortcuts="ArrowLeft" onClick={() => step(-1)}>‹</button>
        <span className={styles.position} role="status">
          <span className="visually-hidden">{item.name}, </span>{index + 1} / {items.length}
        </span>
        <button className="ghost btn-icon" type="button" aria-label="Next artwork" aria-keyshortcuts="ArrowRight" onClick={() => step(1)}>›</button>
      </div>}
      {item.operator && <Link className="ghost" href={operatorPath(item.operator)} prefetch={false}>View operator</Link>}
      {section === 'stories' && item.version && <Link className="ghost" prefetch={false}
        href={{ pathname: '/archive', query: { section: 'patches', item: item.version } }}>Version {item.version}</Link>}
    </div>
  </ImportDialog>;
}

export default function Archive({ sections }: Props) {
  const router = useRouter();
  const openedHere = useRef(false);
  const [q, setQ] = useQueryState('q');
  const hold = useSwitchHold('archive');
  const section = sectionKeys.find(key => key === router.query.section) ?? 'patches';
  const records = sections[section];
  const filtered = filterArt(records, q);
  const selected = records.find(item => item.id === router.query.item);
  const map = interactiveMap(router.query);
  const query = { section, ...(section === 'maps' && { view: 'art' }), ...(q && { q }) };
  const searchLabel = section === 'maps' ? 'Search locations' : `Search ${archiveSections[section].toLowerCase()}`;
  const options = { shallow: true, scroll: false };

  function close() {
    if (openedHere.current) router.back();
    else void router.replace({ pathname: '/archive', query }, undefined, options);
    openedHere.current = false;
  }
  function search(value: string) {
    const panel = hold.ref.current;
    if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start', behavior: 'instant' });
    hold.capture();
    if (section === 'maps' && !value && !router.query.view) {
      void router.replace('/archive?section=maps&view=art', undefined, options);
    }
    setQ(value);
  }

  return <>
    <Head><title>{`${selected ? selected.name + ' | ' : map ? 'Maps | ' : ''}Archive | Endfield | Arkpedia`}</title></Head>
    <PageHeader slim eyebrow="Talos-II // Visual records" title="Archive" stickyActions={!map} actions={
      <div className={styles.tools}>
        <nav className="tabs" aria-label="Archive sections">
          {sectionKeys.map(key => <Link key={key} className="tab" prefetch={false}
            href={{ pathname: '/archive', query: { section: key } }} aria-current={key === section ? 'page' : undefined}>
            {archiveSections[key]}
          </Link>)}
        </nav>
        {section === 'maps' && <div role="region" aria-label="Map views">
          <SegmentedControl label="Map view" value={map ? 'interactive' : 'art'}
            options={[{ value: 'interactive', label: 'Interactive map' }, { value: 'art', label: 'Location art' }]}
            onChange={view => void router.push(view === 'art' ? '/archive?section=maps&view=art' : '/archive?section=maps')} />
        </div>}
        {!map && <div role="search" aria-label="Archive" className={styles.search}>
          <SearchInput label={searchLabel} placeholder={searchLabel} value={q} onChange={search} />
        </div>}
      </div>
    } />
    <main id="main">
      {map ? <EndfieldMap /> : <div id="archive-records" ref={hold.ref} style={hold.style}>
        <span className="visually-hidden" role="status">{filtered.length} matching records</span>
        {router.query.item && !selected && <p className="notice notice-action"><span>Artwork unavailable.</span><button className="ghost" type="button" onClick={close}>Dismiss</button></p>}
        {!filtered.length ? <div className="waiting-box">
          <h2>No matching records</h2>
          <button className="ghost" type="button" onClick={() => search('')}>Clear search</button>
        </div> : <div className={styles.gallery} data-section={section}>
          {filtered.map(item => <Link key={item.id} className="card roster-card rise-in" shallow prefetch={false} scroll={false}
            href={{ pathname: '/archive', query: { ...query, item: item.id } }} aria-haspopup="dialog"
            onNavigate={() => { openedHere.current = true; }}>
            <span className={styles.art} data-ef-rule=""><ContentImg alreadyPinned src={item.image} alt="" data-ef-zoom="" /></span>
            <span className={styles.caption}>
              <span className="entity-title entity-title-sm entity-title-name" data-ef-rule-ink="">{item.name}</span>
              {item.inGameName && <span className="hint">{item.inGameName}</span>}
            </span>
          </Link>)}
        </div>}
      </div>}
      {selected && <ArtworkDialog section={section} item={selected} items={filtered.includes(selected) ? filtered : records}
        show={id => void router.replace({ pathname: '/archive', query: { ...query, item: id } }, undefined, options)} close={close} />}
    </main>
  </>;
}
