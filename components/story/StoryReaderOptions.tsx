import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nativeReaderUrl, type StoryEpisode, type StoryLine } from '@/lib/story/nativeStory';
import { dialogueLog } from '@/lib/story/readerNavigation';
import { defaultReaderOptions, readerChoices, readerRanges, type ReaderOptions } from '@/lib/story/readerSettings';
import type { StoryAnswers } from '@/lib/story/storyChoices';
import { setStoryFavorite, useStoryFavorites } from '@/lib/story/storyFavorites';
import { StoryDoctorSetting, resetStoryDoctor } from './StoryDoctorSetting';
import { StoryLanguagePicker, StoryTextContext, type useRegionalScript } from './StoryReaderLanguage';
import { TermSettings, useTermReset } from './StoryTerms';
import StoryOfflineButton from './StoryOfflineButton';
import { focusReaderPicker, Tool } from './StoryReaderTools';
import { STORY_TEXT } from './strings';
import utility from './StoryUtility.module.css';
import styles from './StoryReaderOptions.module.css';

export function ReadingSettings({ options, update, close, toggleFull, full, language, help }: {
  options:ReaderOptions; update:(next:ReaderOptions, size?:number)=>void; close:()=>void; toggleFull:()=>void; full:boolean;
  language:ReturnType<typeof useRegionalScript>; help:boolean;
}) {
  const t = useSiteText(STORY_TEXT);
  const resetTerms = useTermReset();
  const shortcuts = useRef<HTMLDetailsElement>(null);
  function showHelp() {
    const list = shortcuts.current;
    if (!list) return;
    list.open = true;
    list.querySelector('summary')?.focus({ preventScroll:true });
    list.scrollIntoView({ block:'start', behavior:'instant' });
  }
  useEffect(() => { if (help) showHelp(); }, [help]);
  function range(key:keyof typeof readerRanges) {
    const name = t(`reader.${key}`);
    const value = key === 'textSpeed' && !options[key] ? t('reader.instant') :
      t(key === 'minimum' ? 'reader.seconds' : key === 'side' || key === 'bottom' ? 'reader.pixels' : 'reader.percent',
        { count:key === 'textSpeed' ? options[key] * 4 : options[key] });
    return <label className={styles.range}>
      {name}
      <input type="range" {...readerRanges[key]} value={options[key]} aria-label={name} aria-valuetext={value}
        onChange={event => update({ ...options, [key]:Number(event.currentTarget.value) })} />
      <span>{value}</span>
    </label>;
  }
  function select(key:keyof typeof readerChoices) {
    const name = t(`reader.${key}`);
    return <div className={styles.select}>
      <span>{name}</span>
      <StyledSelect label={name} value={options[key]} align="end"
        options={readerChoices[key].map(value => ({ value, label:t(`reader.${value}`) }))}
        onChange={value => {
          const size = key === 'style' ? value === 'large' ? 24 : value === 'default' ? 18 : 20 : undefined;
          update({ ...options, [key]:value }, size);
        }} />
    </div>;
  }
  function toggle(key:'portraits'|'blurSides'|'highlightLine'|'scriptPortraits'|'parallelEnglish'|'fullScript') {
    return <label className="check"><input type="checkbox" checked={options[key]}
      onChange={event => update({ ...options, [key]:event.currentTarget.checked })} />{t(`reader.${key}`)}</label>;
  }
  return <ImportDialog title={t('reader.settings')} className={utility.dialog} onClose={close}
    actions={<button type="button" className="ghost btn-sm" onClick={showHelp}>{t('reader.help')}</button>}>
    <div className={styles.options} onClickCapture={focusReaderPicker}>
      <StoryLanguagePicker selection={language} />
      {select('style')}
      {select('theme')}
      <StoryDoctorSetting className={styles.select} />
      <TermSettings className={styles.select} />
      <details>
        <summary>{t('reader.advanced')}</summary>
        {select('speaker')}
        {select('position')}
        {select('progress')}
        {select('focusBar')}
        <p>{t('reader.focusBarHint')}</p>
        {range('textSpeed')}
        {range('width')}
        {range('opacity')}
        {range('side')}
        {range('bottom')}
        {toggle('portraits')}
        {toggle('blurSides')}
      </details>
      <details className={styles.scriptOptions}>
        <summary>{t('reader.scriptOptions')}</summary>
        {toggle('fullScript')}
        {options.fullScript && select('currentLine')}
        {select('scriptPictures')}
        {toggle('highlightLine')}
        {toggle('scriptPortraits')}
        {toggle('parallelEnglish')}
        {options.parallelEnglish && language.status === 'reader.languageReflowed' &&
          <p role="status">{t('reader.parallelReflow')}</p>}
        {options.parallelEnglish && language.language === 'en' && <p>{t('reader.parallelHint')}</p>}
      </details>
      <strong>{t('reader.autoplay')}</strong>
      {range('speed')}
      {range('minimum')}
      <p>{t('reader.autoHint')}</p>
      <details ref={shortcuts}>
        <summary>{t('reader.shortcuts')}</summary>
        <p>{t('reader.sceneHelp')}</p>
        <p>{t('reader.scriptHelp')}</p>
        <dl>
          <dt>← →</dt><dd>{t('reader.turns')}</dd>
          <dt>{t('reader.spaceKey')}</dt><dd>{t('reader.space')}</dd>
          <dt>1–3</dt><dd>{t('reader.answers')}</dd>
          <dt>A</dt><dd>{t('reader.autoplay')}</dd>
          <dt>L</dt><dd>{t('reader.log')}</dd>
          <dt>H</dt><dd>{t('reader.focusReading')}</dd>
          <dt>I</dt><dd>{t('reader.hideCycle')}</dd>
          <dt>{t('reader.escapeKey')}</dt><dd>{t('reader.escape')}</dd>
          <dt>F</dt><dd>{t('comic.enter')}</dd>
          <dt>B</dt><dd>{t('favorites.add')}</dd>
          <dt>?</dt><dd>{t('reader.help')}</dd>
        </dl>
      </details>
      <div className={styles.bottom}>
        <button type="button" className="ghost btn-sm" onClick={() => {
          resetStoryDoctor();
          resetTerms();
          language.selectLanguage('en');
          update(defaultReaderOptions, 18);
        }}>{t('reader.reset')}</button>
        <button type="button" className="ghost btn-sm" onClick={() => { close(); toggleFull(); }}>{t(full ? 'comic.exit' : 'comic.enter')}</button>
      </div>
    </div>
  </ImportDialog>;
}

export function DialogueLog({ id, chapterTitle, getLines, revision, lines, indices, position, answers, section, portraits, seek, close }: {
  id:string; revision:string;
  chapterTitle:string; getLines:()=>StoryLine[];
  lines:StoryLine[]; indices:number[]; position:number; answers:StoryAnswers; section:StoryEpisode; portraits:boolean;
  seek:(line:number)=>void; close:()=>void;
}) {
  const t = useSiteText(STORY_TEXT);
  const { tag, fallback, unlinked } = useContext(StoryTextContext);
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(24);
  const [note, setNote] = useState('');
  const [manual, setManual] = useState('');
  const favorites = useStoryFavorites();
  const saved = new Set(favorites.filter(row => row.id === id && row.part === section.index).map(row => row.line));
  const list = useRef<HTMLOListElement>(null);
  const rows = useMemo(() => dialogueLog(lines, indices, answers, position, query), [lines, indices, answers, position, query]);
  const cast = useMemo(() => new Map(section.cast.map(person => [person.id, person])), [section]);
  const search = !!query.trim();
  function jump(index:number) {
    close();
    seek(index);
  }
  async function copy(text:string) {
    setManual('');
    try { await navigator.clipboard.writeText(text); setNote(t('reader.copyDone')); }
    catch { setManual(text); setNote(t('reader.copyManual')); }
  }
  const all = <button type="button" className="ghost btn-sm" disabled={!rows.length} onClick={() => {
    const ordered = search ? rows : [...rows].reverse();
    void copy(ordered.map(row => [row.caption, row.speaker, row.text].filter(Boolean).join(' ')).join('\n'));
  }}>{t('reader.copyAll')}</button>;
  const actions = <><StoryOfflineButton {...{ id, section, answers, position, getLines, tag, fallback }} title={chapterTitle} />{all}</>;
  return <ImportDialog title={t('reader.log')} actions={actions} className={utility.dialog + ' ' + styles.log} onClose={close}>
    <SearchInput label={t('reader.search')} value={query} placeholder={t('reader.searchHint')} onChange={value => {
      setQuery(value);
      setCount(24);
      setNote('');
      setManual('');
      if (list.current) list.current.scrollTop = 0;
    }} onKeyDown={event => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && search && rows.length === 1) {
        event.preventDefault();
        jump(rows[0].index);
      }
    }} />
    <p role="status">{note || (!rows.length ? t(search ? 'reader.noMatches' : 'reader.noLog') :
      search ? t('reader.results', { count:rows.length }) : t('reader.recent'))}</p>
    {manual && <textarea readOnly aria-label={t('reader.copyManual')} value={manual} onFocus={event => event.currentTarget.select()} />}
    <ol ref={list} lang={tag} className={styles.list}>
      {rows.slice(0, count).map(row => {
        const icon = portraits && !unlinked.has(row.index) && row.person && cast.get(row.person)?.icon;
        const line = row.rowId;
        const marked = saved.has(line);
        const original = fallback.has(row.index);
        return <li key={row.index} lang={original ? 'en' : undefined}>
          <button className={'btn-bare ' + styles.jump} type="button" aria-current={row.index === indices[position] ? 'step' : undefined}
            onClick={() => jump(row.index)} title={t('reader.jump', { number:row.index + 1 })}>
            <small>{row.index + 1}</small>
            <span>
              {original && <em>{t('reader.en')}</em>}
              {row.caption && <em>{row.caption}</em>}
              {row.speaker && <strong>
                {icon && <ContentImg src={icon} width={24} height={24} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
                {row.speaker}
              </strong>}
              {row.text}
            </span>
          </button>
          <div className={styles.actions}>
            <Tool icon="share" label={t('reader.copyLink', { number:row.index + 1 })}
              onClick={() => void copy(location.origin + nativeReaderUrl(id, section.index) + '#line-' + line)} />
            <Tool icon="bookmark" pressed={marked} label={t(marked ? 'reader.removeLine' : 'reader.bookmarkLine', { number:row.index + 1 })}
              onClick={() => {
                const issue = setStoryFavorite({ id, part:section.index, line, revision, answers }, !marked);
                setManual('');
                setNote(issue ? t(`favorites.${issue}`) : t(marked ? 'reader.removed' : 'reader.bookmarked'));
              }} />
          </div>
        </li>;
      })}
      {rows.length > count && <li><LoadOnScroll shown={count} total={rows.length} onMore={() => setCount(previous => previous + 24)} /></li>}
    </ol>
  </ImportDialog>;
}
