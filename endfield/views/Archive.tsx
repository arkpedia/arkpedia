import Link from 'next/link';
import { useRouter } from 'next/router';
import { useRef } from 'react';
import ArtworkDialog from '../components/ArtworkDialog';
import GameArt from '../components/GameArt';
import styles from '../components/Archive.module.css';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SkportViewer from '../components/SkportViewer';
import { skportMap } from '../lib/skport';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { archiveSections, filterArt, interactiveMap, sectionKeys } from '../lib/archive';
import type { ArchiveProps } from '../lib/pageData';
import { siteHref } from '../lib/siteHref';
import { useQueryState } from '@/lib/hooks/useQueryState';

export default function Archive({ sections }: ArchiveProps) {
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
    else void router.replace({ pathname: siteHref('/archive'), query }, undefined, options);
    openedHere.current = false;
  }
  function search(value: string) {
    const panel = hold.ref.current;
    if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start', behavior: 'instant' });
    hold.capture();
    if (section === 'maps' && !value && !router.query.view) {
      void router.replace(siteHref('/archive?section=maps&view=art'), undefined, options);
    }
    setQ(value);
  }

  return <>
    <PageMeta title={`${selected ? selected.name + ' | ' : map ? 'Maps | ' : ''}Archive`} path="/endfield/archive"
      description="Arknights: Endfield in pictures: versions, story art, operator stories, bosses, game modes and maps." />
    <PageHeader slim eyebrow="Talos-II // Visual records" title="Archive" stickyActions={!map} actions={
      <div className={styles.tools}>
        <nav className="tabs" aria-label="Archive sections">
          {sectionKeys.map(key => <Link key={key} className="tab" prefetch={false}
            href={{ pathname: siteHref('/archive'), query: { section: key } }} aria-current={key === section ? 'page' : undefined}>
            {archiveSections[key]}
          </Link>)}
        </nav>
        {section === 'maps' && <div role="region" aria-label="Map views">
          <SegmentedControl label="Map view" value={map ? 'interactive' : 'art'}
            options={[{ value: 'interactive', label: 'Interactive map' }, { value: 'art', label: 'Location art' }]}
            onChange={view => void router.push(siteHref(view === 'art' ? '/archive?section=maps&view=art' : '/archive?section=maps'))} />
        </div>}
        {!map && <div role="search" aria-label="Archive" className={styles.search}>
          <SearchInput label={searchLabel} placeholder={searchLabel} value={q} onChange={search} />
        </div>}
      </div>
    } />
    <main id="main">
      {map ? <SkportViewer source={skportMap} /> : <div id="archive-records" ref={hold.ref} style={hold.style}>
        {router.query.item && !selected && <p className="notice notice-action"><span>Artwork unavailable.</span><button className="ghost" type="button" onClick={close}>Dismiss</button></p>}
        <span className="visually-hidden" role="status">{filtered.length} matching records</span>
        {!filtered.length ? <div className="waiting-box">
          <h2>No matching records</h2>
          <button className="ghost" type="button" onClick={() => search('')}>Clear search</button>
        </div> : <div className={styles.gallery} data-section={section}>
          {filtered.map(item => <Link key={item.id} className="card roster-card rise-in" shallow prefetch={false} scroll={false}
            href={{ pathname: siteHref('/archive'), query: { ...query, item: item.id } }} aria-haspopup="dialog"
            onNavigate={() => { openedHere.current = true; }}>
            <span className={styles.art} data-ef-rule=""><GameArt src={item.image} alt="" data-ef-zoom="" /></span>
            <span className={styles.caption}>
              <span className="entity-title entity-title-sm entity-title-name" data-ef-rule-ink="">{item.name}</span>
              {item.operator && <span className="hint">{item.operator}</span>}
              {item.inGameName && <span className="hint">{item.inGameName}</span>}
            </span>
          </Link>)}
        </div>}
      </div>}
      {selected && <ArtworkDialog section={section} item={selected} items={filtered.includes(selected) ? filtered : records}
        show={id => void router.replace({ pathname: siteHref('/archive'), query: { ...query, item: id } }, undefined, options)} close={close} />}
    </main>
  </>;
}
