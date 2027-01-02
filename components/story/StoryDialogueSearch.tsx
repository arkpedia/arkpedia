import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { rememberDialogue, type DialogueReturn } from '@/lib/story/dialogueReturn';
import { finishedSections, SEARCH_BATCH, searchDialogueBatch, type DialogueResult, type DialogueSection } from '@/lib/story/dialogueSearch';
import { dialogueSource } from '@/lib/story/dialogueSearchSource';
import { nativeReaderUrl } from '@/lib/story/nativeStory';
import type { StoryChapters } from '@/lib/story/storyChapters';
import { subscribeDoctorName } from '@/lib/story/storyDoctorStorage';
import { favoriteKey, setStoryFavorite, useStoryFavorites, type StoryFavorite } from '@/lib/story/storyFavorites';
import { storyLanguageTags } from '@/lib/story/storyLanguages';
import { STORY_CATEGORIES } from '@/lib/story/storyLibrary';
import { useStoryProgress } from '@/lib/story/storyProgress';
import { STORY_REPLIES_EVENT, STORY_REPLIES_KEY } from '@/lib/story/storyReplies';
import type { ShelfEntry } from '@/lib/story/storyShelf';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { subscribeStoryLanguage, useStoryLanguagePreference } from '@/lib/story/useStoryLanguagePreference';
import StoryLanguageSelect from './StoryLanguageSelect';
import { ReaderGlyph } from './StoryReaderTools';
import DialogueComparison from './StoryDialogueComparison';
import { useStoryWords } from './useStoryWords';
import styles from './StoryDialogueSearch.module.css';

export default function StoryDialogueSearch({ entries, sections, saved, onRestored }: {
  entries: ShelfEntry[]; sections?: StoryChapters; saved?: DialogueReturn; onRestored: () => void;
}) {
  const progress = useStoryProgress();
  const targets = useMemo(() => finishedSections(entries, sections ?? {}, progress), [entries, sections, progress]);
  const { t } = useStoryWords();
  const allowed = targets.map(target => target.key).join(',');
  useEffect(() => { if (saved) onRestored(); }, [saved, onRestored]);
  if (!targets.length) return <p>{t('dialogue.none')}</p>;
  // An account restore or another tab can retract a completion while the
  // dialog is open. Discard the old search when the permitted set changes.
  return <Search key={allowed} targets={targets} allowed={allowed} restore={saved?.scope === allowed ? saved : undefined} />;
}

function Search({ targets, allowed, restore }: { targets: DialogueSection[]; allowed: string; restore?: DialogueReturn }) {
  const { t } = useStoryWords();
  const { language } = useStoryLanguagePreference();
  const titles = useOfficialStoryTitles();
  const [category, setCategory] = useState(restore?.category ?? '');
  const [chapter, setChapter] = useState(restore?.chapter ?? '');
  const [query, setQuery] = useState(restore?.query ?? '');
  const [scanned, setScanned] = useState(restore?.scanned ?? new Map<string, DialogueResult>());
  const [state, setState] = useState<'idle' | 'running' | 'stopped' | 'done'>(restore ? 'done' : 'idle');
  const [shown, setShown] = useState(restore?.shown ?? 24);
  const [compare, setCompare] = useState('');
  const [note, setNote] = useState('');
  const request = useRef<AbortController | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const position = useRef(restore && { key: restore.focused, scroll: restore.scroll });
  useEffect(() => {
    const saved = position.current;
    if (!saved) return;
    const frame = requestAnimationFrame(() => {
      const results = list.current;
      if (!results) return;
      results.scrollTop = saved.scroll;
      const link = results.querySelector<HTMLAnchorElement>(`[data-result="${saved.key}"]`);
      link?.focus({ preventScroll: true });
      link?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const saved = useStoryFavorites();
  const favorites = useMemo(() => new Set(saved.map(favoriteKey)), [saved]);
  const categories = STORY_CATEGORIES.filter(([id]) => targets.some(row => row.category === id));
  const selected = category ? targets.filter(row => row.category === category) : targets;
  const books = new Map(selected.map(row => [row.id, row.name]));
  const scope = chapter ? selected.filter(row => row.id === chapter) : selected;
  const remaining = scope.filter(row => !scanned.has(row.key));
  const failed = scope.filter(row => scanned.get(row.key)?.status === 'failed');
  const skipped = scope.filter(row => scanned.get(row.key)?.status === 'unavailable').length;
  const notices = { missing:0, mismatch:0, partial:0, reflowed:0 };
  let count = 0;
  const rows = scope.flatMap(target => {
    const result = scanned.get(target.key);
    if (result?.status !== 'searched') return [];
    if (result.notice) notices[result.notice]++;
    const visible = shown - count;
    count += result.matches.length;
    return visible > 0 ? result.matches.slice(0, visible).map(row => ({ target, row, result })) : [];
  });
  const running = state === 'running';

  function reset() {
    request.current?.abort();
    setState('idle');
    setScanned(new Map());
    setShown(24);
    setCompare('');
    setNote('');
    if (list.current) list.current.scrollTop = 0;
  }
  useEffect(() => {
    const stop = subscribeDoctorName(reset);
    const stopLanguage = subscribeStoryLanguage(reset);
    const storage = (event: StorageEvent) => { if (event.key === STORY_REPLIES_KEY || event.key === null) reset(); };
    window.addEventListener('storage', storage);
    window.addEventListener(STORY_REPLIES_EVENT, reset);
    return () => {
      request.current?.abort();
      stop();
      stopLanguage();
      window.removeEventListener('storage', storage);
      window.removeEventListener(STORY_REPLIES_EVENT, reset);
    };
  }, []);

  async function run(batch: DialogueSection[]) {
    if (running || !query.trim() || !batch.length) return;
    const controller = new AbortController();
    request.current = controller;
    setState('running');
    setNote('');
    setCompare('');
    const { signal } = controller;
    await searchDialogueBatch(batch, query, signal, dialogueSource(signal, language), (key, result) => {
      setScanned(previous => new Map(previous).set(key, result));
    });
    if (!signal.aborted) setState('done');
  }

  function bookmark(item: StoryFavorite, marked: boolean) {
    const issue = setStoryFavorite(item, !marked);
    setNote(issue ? t(`favorites.${issue}`) : t(marked ? 'reader.removed' : 'reader.bookmarked'));
  }

  return <div className={styles.search}>
    <div className={styles.scope}>
      <p>{t('dialogue.scope')}</p>
      <StoryLanguageSelect surface="utility" />
    </div>
    {(categories.length > 1 || books.size > 1) && <div className={styles.filters}>
      <StyledSelect label={t('dialogue.category')} value={category}
        options={[{ value: '', label: t('dialogue.all') }, ...categories.map(([value]) => ({ value, label: t(`category.${value}`) }))]}
        onChange={value => { reset(); setCategory(value); setChapter(''); }} />
      <StyledSelect label={t('dialogue.chapter')} value={chapter}
        options={[{ value: '', label: t('dialogue.allChapters') }, ...Array.from(books, ([value, label]) => ({ value, label }))]}
        onChange={value => { reset(); setChapter(value); }} />
    </div>}
    <form className={styles.form} onSubmit={event => { event.preventDefault(); void run(remaining); }}>
      <SearchInput label={t('dialogue.find')} placeholder={t('dialogue.find')} value={query} autoFocus={!restore}
        onChange={value => { reset(); setQuery(value); }} />
      {running ? <button type="button" className="ghost btn-sm" onClick={event => {
        // The same DOM button becomes a submit button on the next render.
        event.preventDefault();
        request.current?.abort(); setState('stopped');
      }}>{t('dialogue.cancel')}</button> :
        <button type="submit" className="ghost btn-sm" disabled={!query.trim() || !remaining.length}>
          {state === 'idle' || !remaining.length ? t('dialogue.start') : t('dialogue.next', { count: Math.min(SEARCH_BATCH, remaining.length) })}
        </button>}
    </form>
    <p role="status" aria-atomic="true">{state === 'idle' ? (scope.length > SEARCH_BATCH && t('dialogue.batch', { count: scope.length, batch: SEARCH_BATCH })) :
      [state === 'stopped' && t('dialogue.stopped'), t('dialogue.done', { done: scanned.size, total: scope.length }),
        t('reader.results', { count }), note].filter(Boolean).join(' · ')}</p>
    {!!skipped && <p>{t('dialogue.skipped', { count: skipped })}</p>}
    {!!notices.missing && <p>{t('dialogue.fallback', { count:notices.missing })}</p>}
    {!!notices.mismatch && <p>{t('dialogue.mismatch', { count:notices.mismatch })}</p>}
    {!!notices.partial && <p>{t('reader.languagePartial')}</p>}
    {!!notices.reflowed && <p>{t('reader.languageReflowed')}</p>}
    {!!failed.length && !running && <p>{t('dialogue.failed', { count: failed.length })}{' '}
      <button type="button" className="ghost btn-sm" onClick={() => void run(failed)}>{t('dialogue.retry')}</button>
    </p>}
    {!!rows.length && <ol className={styles.results} ref={list}>
      {rows.map(({ target, row, result }) => {
        const { id, part, name, section: [, code, title, tag] } = target;
        const { revision, answers } = result;
        const item = { id, part, line: row.line, revision, answers };
        const key = favoriteKey(item);
        const marked = favorites.has(key);
        const number = row.index + 1;
        const save = t(marked ? 'reader.removeLine' : 'reader.bookmarkLine', { number });
        const side = tag === 'before' || tag === 'after' ? t(`chapter.${tag}`) : undefined;
        const section = titles.section(id, code, title, part);
        const edition = row.english ? 'en' : language;
        return <li key={key}>
          <Link prefetch={false} href={nativeReaderUrl(id, part) + '#line-' + row.line} data-result={key}
            onNavigate={() => rememberDialogue({ scope: allowed, language, category, chapter, query, scanned, shown,
              focused: key, scroll: list.current?.scrollTop ?? 0 })}>
            <small id={'section-' + key}>
              <span lang={target.lang}>{name}</span> · {code && code + ' · '}
              {(section || title) && <><span lang={section ? titles.lang : 'en'}>{section || title}</span> · </>}
              {[side, t('chapter.savedLine', { line: number }), row.english && t('reader.en')].filter(Boolean).join(' · ')}
            </small>
            <span lang={storyLanguageTags[edition]}>{row.caption && <em>{row.caption} </em>}{row.speaker && <strong>{row.speaker} </strong>}{row.text}</span>
          </Link>
          <div className={styles.actions}>
            <button type="button" className="btn-bare" aria-label={save} aria-describedby={'section-' + key} title={save} aria-pressed={marked}
              onClick={() => bookmark(item, marked)}><ReaderGlyph icon="bookmark" /></button>
            <button type="button" className="btn-bare" aria-expanded={compare === key} aria-describedby={'section-' + key}
              aria-label={t('dialogue.compareLine', { number })}
              onClick={() => setCompare(compare === key ? '' : key)}>{t('dialogue.compare')}</button>
          </div>
          {compare === key && <DialogueComparison target={target} revision={revision} row={row} answers={answers} edition={edition} />}
        </li>;
      })}
      {shown < count && <li><LoadOnScroll shown={shown} total={count} onMore={() => setShown(previous => previous + 24)} /></li>}
    </ol>}
  </div>;
}
