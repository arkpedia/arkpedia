import { useMemo, useState } from 'react';
import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import { ContentImg } from '@/components/content/ContentImage';
import { withContentPage } from '@/lib/content/server';
import { formatDayMonthYear } from '@/lib/pulls/format';
import { matchesSearch } from '@/lib/search/searchNormalize';
import { UNPLACED, type StoryManga } from '@/lib/story/storyMap';
import styles from '@/components/manga/Manga.module.css';

/*
 * Every official Arknights comic on the Global site, each linking to its pages there. The site's
 * own comic section is a carousel on its home page with no address of its own, so this is the
 * one place a comic can be linked to from its list. The list is the Story Map importer's
 * (scripts/imports/import_story_map.py, from the site's comic list), refreshed with the content
 * release; where each sits on the Story page's map is its `section`.
 */

interface Props {
  /** The official comics, most recently updated first. */
  manga: StoryManga[];
}

const ALL_ARCS = '__all__';

export default function MangaPage({ manga }: Props) {
  const discovery = usePageDiscovery();
  const showStoryLink = pageIsDisclosed('/story', discovery);
  const [query, setQuery] = useState('');
  const [arc, setArc] = useState(ALL_ARCS);
  const floor = useHeightFloor('manga-list');

  const arcOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const comic of manga) {
      const label = comic.section ?? UNPLACED;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const named = [...counts.entries()]
      .filter(([label]) => label !== UNPLACED)
      .sort(([a], [b]) => a.localeCompare(b));
    const unplacedCount = counts.get(UNPLACED);
    return [
      { value: ALL_ARCS, label: `All story arcs (${manga.length})` },
      ...named.map(([label, count]) => ({ value: label, label: `${label} (${count})` })),
      ...(unplacedCount ? [{ value: UNPLACED, label: `${UNPLACED} (${unplacedCount})` }] : []),
    ];
  }, [manga]);

  const filtered = useMemo(() => {
    const q = query.trim();
    return manga.filter((comic) => {
      const sectionLabel = comic.section ?? UNPLACED;
      if (arc !== ALL_ARCS && sectionLabel !== arc) return false;
      if (!q) return true;
      return matchesSearch(`${comic.title} ${comic.description ?? ''} ${sectionLabel}`, q);
    });
  }, [manga, query, arc]);

  const isFiltered = query.trim().length > 0 || arc !== ALL_ARCS;

  return (
    <>
      <PageMeta title="Arknights Manga" description="The official Arknights manga and comics, with where to read each." path="/manga" />
      {/* Reached from the Story page's card, so the way back is to it: a crumb in the eyebrow,
          as the community pages have. */}
      <PageHeader
        eyebrow={showStoryLink ? <>{'Rhodes Island // '}<Link prefetch={false} href="/story">Story</Link>{' // Manga'}</> : 'Rhodes Island // Story // Manga'}
        title="Arknights Manga"
        sub={<>Official comics from the <a href="https://www.arknights.global/" target="_blank" rel="noopener noreferrer">Global site</a>, sorted by latest update and linked to their chapters.</>}
        actions={showStoryLink ? <Link prefetch={false} className="btn btn-sm ghost" href="/story">Story map</Link> : undefined}
      />
      <main>
        <section ref={floor.ref} className="op-section" aria-labelledby="manga-list">
          <h2 id="manga-list">Official comics <span className="hint">{manga.length}</span></h2>
          <div className={styles.toolbar}>
            <div className={styles.search}>
              <SearchInput
                label="Filter official comics"
                placeholder="Search title, synopsis, or story arc…"
                value={query}
                onChange={setQuery}
              />
            </div>
            <div className={styles.arcSelect}>
              <StyledSelect
                label="Story map arc"
                value={arc}
                onChange={setArc}
                options={arcOptions}
              />
            </div>
            {isFiltered && (
              <button
                type="button"
                className="btn-sm ghost"
                onClick={() => { setQuery(''); setArc(ALL_ARCS); }}
              >
                Reset
              </button>
            )}
            <p className={styles.count} role="status">
              {isFiltered ? `Showing ${filtered.length} of ${manga.length}` : `${manga.length} titles`}
            </p>
          </div>
          {filtered.length > 0 ? (
            <ul className={`directory-grid directory-grid-wide ${styles.grid}`}>
              {filtered.map((comic) => {
                const sectionLabel = comic.section ?? UNPLACED;
                return (
                  <li key={comic.id} className={`panel ${styles.item}`}>
                    <a
                      className={`lift ${styles.artLink}`}
                      href={comic.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${comic.title}: all chapters (opens in a new tab)`}
                    >
                      {comic.image ? (
                        <ContentImg src={`/${comic.image}`} alt="" />
                      ) : (
                        <span className={styles.artFallback}>{comic.title}</span>
                      )}
                      {comic.chapters ? (
                        <span className={styles.chapterBadge}>
                          {comic.chapters} {comic.chapters === 1 ? 'ch.' : 'chs.'}
                        </span>
                      ) : null}
                    </a>
                    <div className={styles.body}>
                      <h3 className="entity-title entity-title-sm entity-title-name">{comic.title}</h3>
                      <div className={styles.metaRow}>
                        <span className={`${styles.arcTag} ${comic.section ? '' : styles.arcTagUnplaced}`}>
                          {sectionLabel}
                        </span>
                        {comic.updated && <span>Updated {formatDayMonthYear(comic.updated)}</span>}
                      </div>
                      {comic.description && <p className={styles.synopsis}>{comic.description}</p>}
                      <div className={styles.actions}>
                        <a className="btn btn-sm ghost" href={comic.url} target="_blank" rel="noopener noreferrer">All chapters ↗</a>
                        {comic.latestUrl && comic.chapters && comic.chapters > 1 && (
                          <a className="btn btn-sm ghost" href={comic.latestUrl} target="_blank" rel="noopener noreferrer">Latest chapter ↗</a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={`panel ${styles.empty}`}>
              <p className="label-tag">No matching comics</p>
              <p className="hint">No official comics match the current search or story arc filter.</p>
              <button
                type="button"
                className="btn-sm ghost"
                onClick={() => { setQuery(''); setArc(ALL_ARCS); }}
              >
                Show all comics
              </button>
            </div>
          )}
          {floor.spacer}
        </section>
      </main>
    </>
  );
}

/* bundledWhenUnpublished: no release before this has /manga, and on Vercel there is no data/ to
   build it from. The builder reads only the map compiled into the bundle (a JSON import); once a
   release carries the page, the list comes from the release, so a new comic needs no deployment. */
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/manga', async () => {
  const { bundledStoryMap } = await import('@/lib/story/storyMapData');
  const manga = [...(bundledStoryMap().manga ?? [])].sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''));
  return { props: { manga } };
}, { bundledWhenUnpublished: true });
