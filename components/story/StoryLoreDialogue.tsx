import { Fragment, useRef, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { storyLanguageTags } from '@/lib/story/readerLanguage';
import { lorePath, chooseLoreReply } from '@/lib/story/storyLorePath';
import type { loadLore } from '@/lib/story/storyLoreText';
import type { LoreLine } from '@/lib/story/storyLoreRows.mjs';
import { useStoryWords } from './useStoryWords';
import styles from './StoryLore.module.css';

type Loaded = Awaited<ReturnType<typeof loadLore>>;

export function Transcript({ lines, lang }: { lines:LoreLine[]; lang:string }) {
  const { t } = useStoryWords();
  return <>{lines.map((line, index) => 'text' in line ? <p key={index}>
    {line.speaker && <strong lang={lang} className={styles.speaker}>{line.speaker}</strong>}
    {line.instruction && <small>{t('guide.instruction')} · </small>}<span lang={lang}>{line.text}</span>
  </p> : <Fragment key={index}>
    {line.choices.map((choice, position) => {
      const label = <><span lang={lang}>{choice.label}</span>
        {choice.conditional && <small> · {t('lore.conditional')}</small>}</>;
      const nested = choice.lines.length > 0 && <Transcript lines={choice.lines} lang={lang} />;
      // A single reply continues the conversation. Avoid indenting a
      // sequence of such replies dozens of levels on a narrow screen.
      if (line.choices.length === 1) return <Fragment key={position}>
        <p className={styles.reply}>{label}</p>{nested}
      </Fragment>;
      return nested ? <details key={position} className={styles.branch} open>
        <summary>{label}</summary>{nested}
      </details> : <p className={styles.reply} key={position}>{label}</p>;
    })}
  </Fragment>)}</>;
}

export function LoreSequence({ book }: { book:NonNullable<Loaded> }) {
  const { t } = useStoryWords();
  const title = useRef<HTMLHeadingElement>(null);
  const targets = useRef(new Map<string, HTMLHeadingElement>());
  const [all, setAll] = useState(false);
  const [answers, setAnswers] = useState<number[][]>([]);
  const [from, setFrom] = useState(0);
  const sequence = book.selected!;
  const lang = storyLanguageTags[book.language];
  const lookup = new Map(book.groups.dialogue!.map(row => [row.id, row]));
  const entries = sequence.parts.map(key => lookup.get(key)!);
  const path = lorePath(entries, answers, from);
  const go = (heading:HTMLHeadingElement | null | undefined) => {
    heading?.focus({ preventScroll:true });
    heading?.scrollIntoView({ block:'start' });
  };
  return <article className={styles.detail} data-lore-route={sequence.id} data-lore-language={book.language}>
    <h3 className="entity-title" ref={title} tabIndex={-1} lang={sequence.id === 'main-1-click' ? 'en' : lang}>{sequence.title}</h3>
    <div className={styles.toolbar}>
      <StyledSelect label={t('lore.jump')} value="" align="start"
        options={[{ value:'', label:t('lore.jump') }, ...entries.map((entry, index) => ({
          value:entry.id, label:(index + 1) + ' · ' + entry.title,
        }))]}
        onChange={value => {
          if (!value) return;
          if (!all) setFrom(sequence.parts.indexOf(value));
          requestAnimationFrame(() => go(targets.current.get(value)));
        }} />
      <button type="button" className="ghost btn-sm" aria-pressed={all} onClick={() => setAll(!all)}>
        {t('lore.allReplies')}
      </button>
    </div>
    <p className="hint">{t(all ? 'lore.alternatives' : 'lore.guided')}</p>
    {sequence.id === 'main-1-click' && <p className="hint">{t('lore.variants')}</p>}
    {entries.map((entry,index) => <section key={entry.id} data-lore-part={entry.id} hidden={!all && !path[index]}>
      <h4 tabIndex={-1} ref={el => { if (el) targets.current.set(entry.id, el); else targets.current.delete(entry.id); }}>
        {t('lore.section', { index:index + 1 })}
      </h4>
      {all ? <Transcript lines={entry.lines!} lang={lang} /> : path[index]?.map((line,n) =>
        'text' in line ? <p key={n} lang={lang} data-lore-line="">
          {line.speaker && <strong className={styles.speaker}>{line.speaker}</strong>}{line.text}
        </p> : <div key={n} role="group" aria-label={t('lore.choose')} data-lore-decision={line.decision}>
          {line.choices.map((choice, option) => <button type="button" className={styles.entry}
            key={option} aria-pressed={line.answer === option}
            onClick={event => {
              const group = event.currentTarget.parentElement;
              setAnswers(previous => chooseLoreReply(previous, index, line.decision, option));
              requestAnimationFrame(() => group?.nextElementSibling?.scrollIntoView({ block:'nearest' }));
            }}>
            <span lang={lang}>{choice.label}</span>
            {choice.conditional && <small>{t('lore.conditional')}</small>}
            <span aria-hidden="true">{line.answer === option ? '✓' : '›'}</span>
          </button>)}
        </div>)}
    </section>)}
    <button type="button" className="ghost btn-sm" onClick={() => {
      setFrom(0);
      go(title.current);
    }}>{t('lore.top')}</button>
  </article>;
}
