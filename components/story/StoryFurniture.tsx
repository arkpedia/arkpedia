import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { indexFurniture, loadFurniture, searchFurniture, type FurnitureGroup, type FurnitureText } from '@/lib/story/furniture';
import { isStoryLanguage, storyLanguages, storyLanguageTags, type StoryLanguage } from '@/lib/story/readerLanguage';
import { initialRelatedLanguage } from '@/lib/story/relatedLanguage';
import { furnitureEventHref } from '@/lib/story/relatedLinks';
import { useStoryWords } from './useStoryWords';
import styles from './StoryFurniture.module.css';

// The game embeds italic emphasis. Render only those pairs as React
// elements, leaving all other source characters as ordinary text.
function text(value: string) {
  return value.split(/<i>(.*?)<\/i>/gs).map((part, i) => i % 2 ? <em key={i}>{part}</em> : part);
}

function Description({ row, language }: { row: FurnitureText; language: StoryLanguage }) {
  const { t } = useStoryWords();
  return <span className={styles.copy} lang={storyLanguageTags[row[2] ? 'en' : language]}>
    <strong>{text(row[0])}{!!row[2] && <small> · {t('reader.en')}</small>}</strong>
    <span>{text(row[1])}</span>
  </span>;
}

type Group = ReturnType<typeof searchFurniture>[number];

function GroupRows({ group, language, expanded }: { group: Group; language: StoryLanguage; expanded: boolean }) {
  const { t } = useStoryWords();
  const names = useOfficialRecordNames();
  const [open, setOpen] = useState(expanded);
  const [shown, setShown] = useState(30);
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{group.title ? <Description row={group.title} language={language} /> :
      <strong>{t('related.individual')}</strong>}</summary>
    {open && <div className={styles.entries}>
      {group.events.map(name => <Link prefetch={false} key={name} href={furnitureEventHref(name)}>
        {names.eventName(name)} <span aria-hidden="true">→</span>
      </Link>)}
      {group.items.slice(0, shown).map((row, i) => <Description key={i} row={row} language={language} />)}
      <LoadOnScroll shown={shown} total={group.items.length} onMore={() => setShown(n => n + 30)} />
    </div>}
  </details>;
}

function Results({ groups, query, language }: { groups: Group[]; query: string; language: StoryLanguage }) {
  const { t } = useStoryWords();
  const [shown, setShown] = useState(20);
  return <div className={styles.results}>
    {!groups.length && <p role="status">{t('related.none')}</p>}
    {groups.slice(0, shown).map((group, i) => <GroupRows key={group.id} group={group}
      language={language} expanded={!!query.trim() && (groups.length <= 4 || i === 0)} />)}
    <LoadOnScroll shown={shown} total={groups.length} onMore={() => setShown(n => n + 20)} />
  </div>;
}

export default function StoryFurniture() {
  const { t } = useStoryWords();
  const [language, setLanguage] = useState<StoryLanguage>(initialRelatedLanguage);
  const [query, setQuery] = useState('');
  const [retry, setRetry] = useState(0);
  const [groups, setGroups] = useState<FurnitureGroup[] | null>();
  const individual = t('related.individual');
  const index = useMemo(() => groups && indexFurniture(groups, individual), [groups, individual]);
  const matches = useMemo(() => index && searchFurniture(index, query), [index, query]);
  useEffect(() => {
    const controller = new AbortController();
    void loadFurniture(language, controller.signal).then(rows => {
      if (!controller.signal.aborted) setGroups(rows ?? null);
    });
    return () => controller.abort();
  }, [language, retry]);

  return <div className={styles.browser}>
    <div className={styles.controls}>
      <SearchInput label={t('related.search')} placeholder={t('related.placeholder')} value={query} onChange={setQuery} />
      <StyledSelect label={t('related.language')} align="end" value={language}
        options={storyLanguages.map(value => ({ value, label: t(`reader.${value}`) }))}
        onChange={value => {
          if (!isStoryLanguage(value) || value === language) return;
          setGroups(undefined);
          setLanguage(value);
        }} />
    </div>
    {matches === undefined ? <p role="status">{t('related.loading')}</p> : matches === null ?
      <div className={styles.failed}><p role="alert">{t('related.error')}</p>
        <button type="button" className="ghost btn-sm" onClick={() => { setGroups(undefined); setRetry(n => n + 1); }}>
          {t('reader.retry')}
        </button>
      </div> : <Results key={query} groups={matches} query={query} language={language} />}
  </div>;
}
