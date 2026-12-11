import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { ContentImg } from '@/components/content/ContentImage';
import { withContentPage } from '@/lib/content/server';
import { formatDayMonthYear } from '@/lib/pulls/format';
import { type StoryManga } from '@/lib/story/storyMap';
import { STORY_TEXT } from '@/components/story/strings';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { storyMapLabelId } from '@/lib/i18n/recordEditorialText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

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

export default function MangaPage({ manga }: Props) {
  const t = useSiteText(STORY_TEXT);
  const locale = useSiteLocale();
  // Titles and blurbs in the reader's language where translated; a place on the map by the game's own name.
  const record = useRecordEditorialText('record-manga');
  const official = useOfficialRecordNames();
  // A place that is no faction's name alone (Crimson Troupe) reads as the map's own label does.
  const mapLabel = useRecordEditorialText('record-story-map');
  const place = (section: string) => official.faction(section) ?? mapLabel(storyMapLabelId(section), 'text', section).text;
  return (
    <>
      <PageMeta title={t('manga.title')} description={t('manga.description')} path="/manga" />
      {/* Reached from the Story page's card, so the way back is to it: a crumb in the eyebrow,
          as the community pages have. */}
      <PageHeader eyebrow={withSlots(t('manga.eyebrow', { story: slot('story') }), { story: <Link prefetch={false} href="/story">{t('manga.eyebrowStory')}</Link> })} title={t('manga.heading')}
        sub={withSlots(t('manga.sub', { link: slot('link') }), { link: <a href="https://www.arknights.global/" target="_blank" rel="noopener noreferrer">{t('manga.globalSite')}</a> })}
        />
      <main>
        <section className="op-section" aria-labelledby="manga-list">
          <h2 id="manga-list">{t('manga.list')} <span className="hint">{manga.length}</span></h2>
          <ul className="directory-grid directory-grid-wide manga-grid">
            {manga.map((comic) => {
              const title = record(comic.id, 'title', comic.title);
              const blurb = comic.description ? record(comic.id, 'description', comic.description) : null;
              return (
              <li key={comic.id} className="panel directory-card manga-card">
                <a className="manga-cover" href={comic.url} target="_blank" rel="noopener noreferrer" aria-label={t('manga.cover', { title: title.text })}>
                  {comic.image ? <ContentImg src={`/${comic.image}`} alt="" /> : <span className="manga-cover-missing" lang={title.lang}>{title.text}</span>}
                </a>
                <div className="manga-body">
                  <p className="manga-meta hint">
                    {comic.updated && t('manga.updated', { date: formatDayMonthYear(comic.updated, locale) })}
                    {comic.updated && comic.chapters ? ' · ' : ''}
                    {comic.chapters ? t('manga.chapters', { count: comic.chapters }) : ''}
                  </p>
                  <h3 className="entity-title entity-title-sm entity-title-name" lang={title.lang}>{title.text}</h3>
                  {blurb && <p className="manga-description" lang={blurb.lang}>{blurb.text}</p>}
                  <p className="manga-place hint">{t('manga.place', { section: comic.section ? place(comic.section) : t('manga.unplaced') })}</p>
                  <div className="manga-actions">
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
