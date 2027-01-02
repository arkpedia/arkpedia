import Link from 'next/link';
import { useEffect, useState } from 'react';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { nativeReaderUrl } from '@/lib/story/nativeStory';
import { isStoryLanguage, storyLanguages, storyLanguageTags, type StoryLanguage } from '@/lib/story/readerLanguage';
import { initialRelatedLanguage } from '@/lib/story/relatedLanguage';
import type { Section } from '@/lib/story/storyChapters';
import { loadWritings, writingMatches, writingPrerequisite } from '@/lib/story/storyWritings';
import { writingSections, type Writing, type WritingGroups, type WritingKind } from '@/lib/story/writingGroups.mjs';
import { useStoryWords } from './useStoryWords';
import styles from './StoryWritings.module.css';

type Book = { id: string; sections: Section[] };

function Outcomes({ entry, lang }: { entry: Pick<Writing, 'success' | 'failure' | 'outcome'>; lang: string }) {
  const { t } = useStoryWords();
  return <>{(['success', 'failure', 'outcome'] as const).map(kind => entry[kind] &&
    <details key={kind}><summary>{t(`writing.${kind}`)}</summary>
      <p lang={lang}>{entry[kind]}</p>
    </details>)}</>;
}

function PageText({ id, sections, entry, lang }: Book & { entry: Writing; lang: string }) {
  const { t } = useStoryWords();
  const links = entry.links?.filter(link => sections.some(([index]) => index === link.part));
  return <div className={styles.detail}>
    {entry.subtitle && <p className={styles.subtitle} lang={lang}>{entry.subtitle}</p>}
    <p lang={lang}>{entry.text}</p>
    <Outcomes entry={entry} lang={lang} />
    {entry.options?.map(option => <details key={option.id}>
      <summary lang={lang}>{option.title}</summary>
      <p lang={lang}>{option.text}</p>
      <Outcomes entry={option} lang={lang} />
    </details>)}
    {!!links?.length && <div className={styles.related}>
      <strong>{t('writing.follow')}</strong>
      {links.map(({ part, caption }) => <Link key={part} prefetch={false} href={nativeReaderUrl(id, part)}>
        <span lang={lang}>{caption}</span><span aria-hidden="true">→</span>
      </Link>)}
    </div>}
  </div>;
}

function Entry({ id, sections, row, number, titles, lang }: Book & {
  row: Writing; number: number; titles: boolean; lang: string;
}) {
  const { t } = useStoryWords();
  const [open, setOpen] = useState(false);
  const code = row.after;
  const part = code && writingPrerequisite(sections, code);
  const terminal = row.id;
  const title = row.title || (terminal === 'LETTER' || terminal === 'TYPE_WRITER' || terminal === 'RECORD'
    ? t(`writing.${terminal}`) : undefined);
  const show = (titles || open) && !!title;
  return <article data-story-writing={row.id}>
    <div className={styles.hint}>
      <button type="button" className={'btn-bare ' + styles.lead} aria-expanded={open} onClick={() => setOpen(!open)}>
        <strong lang={show && row.title ? lang : undefined}>{show ? title : t('writing.entry', { number })}</strong>
        {open ? t('writing.hide') : t('writing.reveal')}
      </button>
      {code && (typeof part === 'number' ? <Link prefetch={false} href={nativeReaderUrl(id, part)}>
        {t('writing.read', { code })}</Link> : <span>{t('writing.after', { code })}</span>)}
    </div>
    {(titles || open) && (row.condition || row.prestige) && <p className={styles.condition}>
      {t(row.prestige ? 'writing.prestige' : 'writing.requirement')} · <span lang={lang}>{row.condition || row.prestige}</span>
    </p>}
    {open && <PageText entry={row} lang={lang} id={id} sections={sections} />}
  </article>;
}

function Entries({ rows, query, ...props }: Book & { rows: Writing[]; titles: boolean; lang: string; query: string }) {
  const { t } = useStoryWords();
  const [shown, setShown] = useState(24);
  const matches = rows.flatMap((row, i) => writingMatches(row, query) ? [{ row, number: i + 1 }] : []);
  return <div className={styles.rows}>
    {!matches.length && <p role="status">{t('writing.empty')}</p>}
    {matches.slice(0, shown).map(item => <Entry key={item.row.id} {...item} {...props} />)}
    <LoadOnScroll shown={shown} total={matches.length} onMore={() => setShown(n => n + 24)} />
  </div>;
}

export default function StoryWritings({ id, sections }: Book) {
  const { t } = useStoryWords();
  const kinds = Object.keys(writingSections[id]) as WritingKind[];
  const [kind, setKind] = useState(kinds[0]);
  const [language, setLanguage] = useState<StoryLanguage>(initialRelatedLanguage);
  const [groups, setGroups] = useState<WritingGroups | null>();
  const [titles, setTitles] = useState(false);
  const [query, setQuery] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void loadWritings(id, language, controller.signal).then(result => {
      if (!controller.signal.aborted) setGroups(result ?? null);
    });
    return () => controller.abort();
  }, [id, language, retry]);
  const options = storyLanguages.map(value => ({ value, label: t(`reader.${value}`) }));
  return <div className={styles.book}>
    <div className={styles.controls}>
      {kinds.length > 1 ? <StyledSelect label={t('writing.section')} value={kind}
        options={kinds.map(value => ({ value, label: t(`writing.${value}`) }))}
        onChange={value => {
          const next = kinds.find(k => k === value);
          if (next && next !== kind) { setKind(next); setQuery(''); setTitles(false); }
        }} /> : <strong>{t(`writing.${kind}`)}</strong>}
      <StyledSelect label={t('writing.language')} align="end" value={language} options={options}
        onChange={value => {
          if (!isStoryLanguage(value) || value === language) return;
          setGroups(undefined);
          setLanguage(value);
        }} />
    </div>
    {groups === undefined ? <p role="status">{t('writing.loading')}</p> : !groups ?
      <div className={styles.warning}>
        <p role="alert">{t('writing.error')}</p>
        <button type="button" className="btn-bare" onClick={() => { setGroups(undefined); setRetry(n => n + 1); }}>
          {t('reader.retry')}
        </button>
      </div> : <>
        <div className={styles.warning}>
          {titles ? <SearchInput label={t('writing.search')} placeholder={t('writing.search')} value={query} onChange={setQuery} /> :
            <p>{t('writing.spoilers')}</p>}
          <button type="button" className="btn-bare" onClick={() => { setTitles(!titles); setQuery(''); }}>
            {t(titles ? 'writing.hideTitles' : 'writing.titles')}
          </button>
        </div>
        <Entries key={JSON.stringify([kind, titles, query])} rows={groups[kind] ?? []} query={query}
          lang={storyLanguageTags[language]} titles={titles} id={id} sections={sections} />
      </>}
  </div>;
}
