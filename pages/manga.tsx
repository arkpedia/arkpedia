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
import { STORY_TEXT } from '@/components/story/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { slot, withSlots } from '@/components/pulls/withSlots';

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
  const t = useSiteText(STORY_TEXT);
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
      { value: ALL_ARCS, label: t('manga.arcAll', { count: manga.length }) },
      ...named.map(([label, count]) => ({ value: label, label: t('manga.arcOption', { arc: label, count }) })),
      ...(unplacedCount ? [{ value: UNPLACED, label: t('manga.arcOption', { arc: t('manga.unplaced'), count: unplacedCount }) }] : []),
    ];
  }, [manga, t]);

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
      <PageMeta title={t('manga.title')} description={t('manga.description')} path="/manga" />
      {/* Reached from the Story page's card, so the way back is to it: a crumb in the eyebrow,
          as the community pages have. */}
      <PageHeader
        eyebrow={showStoryLink ? withSlots(t('manga.eyebrow', { story: slot('story') }), { story: <Link prefetch={false} href="/story">{t('manga.eyebrowStory')}</Link> }) : t('manga.eyebrow', { story: t('manga.eyebrowStory') })}
        title={t('manga.heading')}
        sub={withSlots(t('manga.subSorted', { link: slot('link') }), { link: <a href="https://www.arknights.global/" target="_blank" rel="noopener noreferrer">{t('manga.globalSite')}</a> })}
        actions={showStoryLink ? <Link prefetch={false} className="btn btn-sm ghost" href="/story">{t('manga.storyMap')}</Link> : undefined}
      />
      <main>
        <section ref={floor.ref} className="op-section" aria-labelledby="manga-list">
          <h2 id="manga-list">{t('manga.list')} <span className="hint">{manga.length}</span></h2>
          <div className={styles.toolbar}>
            <div className={styles.search}>
              <SearchInput
                label={t('manga.filterLabel')}
                placeholder={t('manga.filterPlaceholder')}
                value={query}
                onChange={setQuery}
              />
            </div>
            <div className={styles.arcSelect}>
              <StyledSelect
                className={styles.arcSelectControl}
                label={t('manga.arcLabel')}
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
                {t('manga.reset')}
              </button>
            )}
            <p className={styles.count} role="status">
              {isFiltered ? t('manga.showing', { shown: filtered.length, count: manga.length }) : t('manga.titles', { count: manga.length })}
            </p>
          </div>
          {filtered.length > 0 ? (
            <ul className={`directory-grid directory-grid-wide ${styles.grid}`}>
              {filtered.map((comic) => {
                const sectionLabel = comic.section ?? t('manga.unplaced');
                return (
                  <li key={comic.id} className={`panel ${styles.item}`}>
                    <a
                      className={`lift ${styles.artLink}`}
                      href={comic.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('manga.cover', { title: comic.title })}
                    >
                      {comic.image ? (
                        <ContentImg src={`/${comic.image}`} alt="" />
                      ) : (
                        <span className={styles.artFallback}>{comic.title}</span>
                      )}
                      {comic.chapters ? (
                        <span className={styles.chapterBadge}>
                          {t('manga.chaptersShort', { count: comic.chapters })}
                        </span>
                      ) : null}
                    </a>
                    <div className={styles.body}>
                      <h3 className="entity-title entity-title-sm entity-title-name">{comic.title}</h3>
                      <div className={styles.metaRow}>
                        <span className={`${styles.arcTag} ${comic.section ? '' : styles.arcTagUnplaced}`}>
                          {sectionLabel}
                        </span>
                        {comic.updated && <span>{t('manga.updated', { date: formatDayMonthYear(comic.updated) })}</span>}
                      </div>
                      {comic.description && <p className={styles.synopsis}>{comic.description}</p>}
                      <div className={styles.actions}>
                        <a className="btn btn-sm ghost" href={comic.url} target="_blank" rel="noopener noreferrer">{t('manga.all')}</a>
                        {comic.latestUrl && comic.chapters && comic.chapters > 1 && (
                          <a className="btn btn-sm ghost" href={comic.latestUrl} target="_blank" rel="noopener noreferrer">{t('manga.latest')}</a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={`panel ${styles.empty}`}>
              <p className="label-tag">{t('manga.noneTitle')}</p>
              <p className="hint">{t('manga.noneBody')}</p>
              <button
                type="button"
                className="btn-sm ghost"
                onClick={() => { setQuery(''); setArc(ALL_ARCS); }}
              >
                {t('manga.showAll')}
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
