import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { lorePlanner, tutorialTheme } from '@/lib/story/storyLore';
import { loadLore, loreFile, loreIndex, loreResults, type LoreResult } from '@/lib/story/storyLoreText';
import { isStoryLanguage, storyLanguages, storyLanguageTags } from '@/lib/story/readerLanguage';
import { useStoryLanguagePreference } from './StoryReaderLanguage';
import { useStoryWords } from './useStoryWords';
import { LoreSequence, Transcript } from './StoryLoreDialogue';
import styles from './StoryLore.module.css';

type Loaded = Awaited<ReturnType<typeof loadLore>>;
const page = 24;
type Position = { key:string; top:number };
type Step = { result:LoreResult; origin:Position };

function LoreBook({ book, is }: { book:NonNullable<Loaded>; is:boolean }) {
  const { t } = useStoryWords();
  const lang = storyLanguageTags[book.language];
  const index = useMemo(() => loreIndex(book.groups), [book]);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [limit, setLimit] = useState(page);
  const [trail, setTrail] = useState<Step[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const restore = useRef<Position | null>(null);
  const selected = trail.at(-1)?.result;
  const matches = useMemo(() => loreResults(index.rows, kind, query), [index, kind, query]);

  // Keep navigation inside this dialog. The chapter's URL, saved line and
  // completion state never represent an optional scene or choice.
  const scroll = () => root.current?.closest<HTMLElement>('.account-dialog-body');
  function visit(result:LoreResult, key:string) {
    const origin = { key, top:scroll()?.scrollTop ?? 0 };
    setTrail(previous => [...previous, { result, origin }]);
  }
  function back(at:number) {
    restore.current = trail[at].origin;
    setTrail(trail.slice(0, at));
  }
  useClientLayoutEffect(() => {
    const body = scroll();
    if (!body || !root.current) return;
    const position = restore.current;
    restore.current = null;
    if (!position && !selected) return;
    body.scrollTop = position?.top ?? 0;
    const target = position ? root.current.querySelector<HTMLElement>('[data-lore-target="' + position.key + '"]')
      : root.current.querySelector('h3');
    target?.focus({ preventScroll:true });
  }, [trail, selected]);

  const row = selected?.entry;
  const next = row?.next && index.targets.get('scene/' + row.next);
  const choices = row?.choices?.map(id => index.targets.get('choice/' + id)!);
  return <div ref={root} data-lore-language={book.language}>
    {selected && row ? <article className={styles.detail} data-lore-detail={row.id}>
      <div className={styles.toolbar}>
        <button type="button" className="ghost btn-sm" onClick={() => back(trail.length - 1)}>
          <span aria-hidden="true">← </span>{t(trail.length === 1 ? 'lore.return' : 'lore.back')}
        </button>
        {trail.length > 1 && <button type="button" className="btn-bare" onClick={() => back(0)}>{t('lore.return')}</button>}
      </div>
      <h3 className="entity-title" tabIndex={-1} lang={lang}>{row.title}</h3>
      {row.text && <p lang={lang}>{row.text}</p>}
      {row.detail && <p lang={lang}>{row.detail}</p>}
      {row.lines && <div data-lore-transcript={selected.kind}>
        {selected.kind === 'boss' && <h4>{t('lore.operation')}</h4>}
        {selected.kind === 'other' && <p className="hint">{t('lore.unplaced')}</p>}
        {selected.kind === 'guide' && <p className="hint">{t('lore.instructions')}</p>}
        {selected.kind === 'message' && <p className="hint">{t('lore.prompts')}</p>}
        {row.lines.some(line => 'choices' in line) && <p className="hint">{t('lore.alternatives')}</p>}
        <Transcript lines={row.lines} lang={lang} />
      </div>}
      {choices && <section>
        <h4>{t(is ? 'lore.related' : 'lore.choice')}</h4>
        {choices.map(choice => <button type="button" className={styles.entry} key={choice.entry.id}
          data-lore-target={choice.entry.id} data-lore-choice={choice.entry.id}
          onClick={() => visit(choice, choice.entry.id)}>
          <span lang={lang}>{choice.entry.title}</span><span aria-hidden="true">›</span>
        </button>)}
      </section>}
      {next && <button type="button" className="ghost" data-lore-target="next" data-lore-next={next.entry.id}
        onClick={() => visit(next, 'next')}>{t('lore.outcome')} <span aria-hidden="true">→</span></button>}
    </article> : <>
      <div className={styles.toolbar}>
        <SearchInput className={styles.search} label={t('lore.search')} placeholder={t('lore.search')} value={query}
          onChange={value => { setQuery(value); setLimit(page); }} />
        {index.kinds.length > 1 && <StyledSelect label={t('lore.kind')} value={kind} align="end"
          options={[{ value:'', label:t('lore.all') }, ...index.kinds.map(value => ({ value, label:t(`lore.${value}`) }))]}
          onChange={value => { setKind(value); setLimit(page); }} />}
      </div>
      {index.kinds.includes('scene') && <p className="hint">{t('lore.note')}</p>}
      {!matches.length && <p role="status">{t('lore.none')}</p>}
      <ul className={styles.list}>
        {matches.slice(0, limit).map(result => {
          const key = result.kind + '/' + result.entry.id;
          return <li key={key}><button type="button" className={styles.entry} data-lore-target={key}
            data-lore-entry={result.entry.id} data-lore-kind={result.kind} onClick={() => visit(result, key)}>
            <span lang={lang}>{result.entry.title} {result.variant && <small>{result.variant}</small>}</span>
            {!kind && index.kinds.length > 1 && <small>{t(`lore.${result.kind}`)}</small>}
            <span aria-hidden="true">›</span>
          </button></li>;
        })}
      </ul>
      {matches.length > limit && <button type="button" className="ghost" onClick={() => setLimit(n => n + page)}>
        {t('lore.more')}
      </button>}
    </>}
  </div>;
}

export default function StoryLore({ theme, route }: { theme:string; route?:string }) {
  const { t } = useStoryWords();
  const { language, selectLanguage } = useStoryLanguagePreference();
  const planner = lorePlanner(theme);
  const listed = usePageVisibility().includes('is');
  const [ready, setReady] = useState(false);
  const [attempt, retry] = useState(0);
  const request = useMemo(() => ({ theme, language, attempt, route }), [theme, language, attempt, route]);
  const [result, setResult] = useState<{ request:typeof request; loaded:Loaded }>();
  useEffect(() => { setReady(true); }, []);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    loadLore(request.theme, request.language, controller.signal, fetch, request.route).then(loaded => {
      if (!controller.signal.aborted) setResult({ request, loaded });
    });
    return () => controller.abort();
  }, [request, ready]);
  const current = result?.request === request ? result : undefined;
  const loaded = current?.loaded;
  const missing = !!loaded && !loreFile(theme, language, route);
  return <div data-lore-book={theme}>
    <div className={styles.toolbar}>
      <strong>{t(tutorialTheme(theme) ? 'lore.guide' : route ? 'lore.dialogue' : 'lore.title')}</strong>
      {listed && planner && <Link prefetch={false} href={planner}>{t('lore.planner')} <span aria-hidden="true">→</span></Link>}
      <StyledSelect label={t('reader.storyLanguage')} value={language} align="end"
        options={storyLanguages.map(value => ({ value, label:t(`reader.${value}`) }))}
        onChange={value => { if (isStoryLanguage(value)) selectLanguage(value); }} />
    </div>
    {!current && <p role="status">{t('reader.languageLoading')}</p>}
    {current && loaded?.language !== language && <p role="status">
      {t(!loaded ? 'lore.failed' : missing ? (route ? 'lore.routeMissing' : 'lore.missing') : 'reader.languageFailed')}{' '}
      {!missing && <button className="ghost btn-sm" type="button" onClick={() => retry(n => n + 1)}>{t('reader.retry')}</button>}
    </p>}
    {loaded && (loaded.selected ? <LoreSequence book={loaded} /> : <LoreBook book={loaded} is={!!planner} />)}
  </div>;
}
