import Link from 'next/link';
import { useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { mangaId, mangaReaderUrl, useMangaSeries } from '@/lib/story/mangaReader';
import { nativeReaderUrl, useStoryStats, type StoryLine, type StoryStats } from '@/lib/story/nativeStory';
import { favoriteKey, setStoryFavorite, useStoryFavorites, type StoryFavorite } from '@/lib/story/storyFavorites';
import { savedLineNumber, storyRowPosition } from '@/lib/story/storyRowAddress';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { ReaderGlyph, Tool } from './StoryReaderTools';
import { STORY_TEXT } from './strings';
import utility from './StoryUtility.module.css';
import styles from './StoryFavorites.module.css';

interface Active {
  id: string; part: number; chapter: StoryStats; lines: StoryLine[];
  text?: { tag:string; fallback:ReadonlySet<number> };
}

export function SavePassage({ row, onMessage }: { row: StoryFavorite; onMessage: (message: string) => void }) {
  const t = useSiteText(STORY_TEXT);
  const saved = useStoryFavorites().some(other => favoriteKey(other) === favoriteKey(row));
  return <Tool icon="bookmark" label={t(saved ? 'favorites.remove' : mangaId(row.id) ? 'favorites.page' : 'favorites.add')}
    pressed={saved} onClick={() => {
      const error = setStoryFavorite(row, !saved);
      onMessage(error ? t(`favorites.${error}`) : '');
    }} />;
}

type Jump = (row: StoryFavorite) => void;
interface Options {
  active?: Active;
  onJump?: Jump;
  manga?: { id: string; part: number };
}

function Entry({ row, active, onJump, onClose, onRemove }: Options & { onClose: () => void; row: StoryFavorite; onRemove: () => void }) {
  const t = useSiteText(STORY_TEXT);
  const titles = useOfficialStoryTitles();
  const { id, part, line } = row;
  const comic = mangaId(id);
  // Read only the small catalogue record. Excerpts use the open script,
  // never a bulk download of all the reader's bookmarked chapters.
  const series = useMangaSeries(comic ? id : undefined);
  const stats = useStoryStats(!comic && active?.id !== id ? id : undefined);
  const chapter = active?.id === id ? active.chapter : stats;
  const episode = chapter?.sections.find(section => section.index === part);
  const index = active?.id === id && active.part === part ? storyRowPosition(active.lines, line) : -1;
  const passage = active?.lines[index];
  const selected = row.revision === chapter?.revision ? row.answers?.[index] : undefined;
  // Some legacy transcript strings split punctuation into extra numbered
  // choices. Use the same translated answer labels as the active reader.
  const excerpt = passage?.decision
    ? (selected !== undefined && passage.decision[selected]?.label) ||
      passage.decision.map(({ label }, i) => (i + 1) + '. ' + label).join('\n')
    : passage?.text;
  const lang = active?.text && !active.text.fallback.has(index) ? active.text.tag : 'en';
  const regionalTitle = !comic && titles.group(id);
  const title = series?.title || regionalTitle || chapter?.title || id;
  const section = episode && (titles.section(id, episode.code, episode.title, episode.index) || episode.title);
  const position = comic ? t('shelf.bookmark', { chapter:part, page:line })
    : [episode?.code, section || t('favorites.section', { number:part + 1 }), t('chapter.savedLine', { line:savedLineNumber(id, part, line) })].filter(Boolean).join(' · ');
  const href = comic ? mangaReaderUrl(id, part, line) : nativeReaderUrl(id, part) + '#bookmark-' + line;
  const remove = t('favorites.removeNamed', { title:title + ' · ' + position });
  return <li>
    <Link href={href} prefetch={false} scroll={false} onNavigate={event => {
      onClose();
      if (!onJump) return;
      event.preventDefault();
      onJump(row);
    }}>
      <strong lang={regionalTitle ? titles.lang : undefined}>{title}</strong>
      <small>{position}</small>
      {passage && <span lang={lang}>{[passage.speaker, excerpt].filter(Boolean).join(' · ')}</span>}
    </Link>
    <button type="button" className="btn-bare" aria-label={remove} title={remove} onClick={onRemove}><ReaderGlyph icon="exit" /></button>
  </li>;
}

export function FavoriteDialog({ active, manga, onJump, onClose }: Options & { onClose: () => void }) {
  const t = useSiteText(STORY_TEXT);
  const rows = useStoryFavorites();
  const [count, setCount] = useState(16);
  const [error, setError] = useState(false);
  return <ImportDialog title={t('favorites.reader')} className={utility.dialog} onClose={onClose}>
    {!rows.length ? <p className={utility.explanation}>{t('favorites.empty')}</p> : <ul className={styles.rows}>
      {rows.slice(0, count).map(row => {
        const current = manga ?? active;
        return <Entry key={favoriteKey(row)} row={row} active={active} onClose={onClose}
          onJump={current?.id === row.id && current.part === row.part ? onJump : undefined} onRemove={() => setError(!!setStoryFavorite(row, false))} />;
      })}
    </ul>}
    <LoadOnScroll shown={count} total={rows.length} onMore={() => setCount(old => old + 16)} />
    {error && <p role="alert">{t('favorites.failed')}</p>}
  </ImportDialog>;
}

export function FavoriteList({ library, ...options }: Options & { library?: boolean }) {
  const [open, setOpen] = useState(false);
  const t = useSiteText(STORY_TEXT);
  return <>
    {library ? <button type="button" className={'btn-bare ' + styles.library} aria-label={t('favorites.reader')}
      title={t('favorites.reader')} onClick={() => setOpen(true)}><ReaderGlyph icon="bookmarks" /><span>{t('favorites.list')}</span></button>
      : <Tool icon="bookmarks" label={t('favorites.reader')} onClick={() => setOpen(true)}><span>{t('favorites.list')}</span></Tool>}
    {open && <FavoriteDialog {...options} onClose={() => setOpen(false)} />}
  </>;
}
