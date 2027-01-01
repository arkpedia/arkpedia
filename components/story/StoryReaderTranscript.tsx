import { memo, useMemo, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { ContentImg } from '@/components/content/ContentImage';
import type { StoryLine, StoryEpisode, StorySpeaker } from '@/lib/story/nativeStory';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { TranscriptPosition } from '@/lib/story/storyTrail';
import type { StoryAnswers } from '@/lib/story/storyChoices';
import StoryReaderChoices, { type AnswerChoice } from './StoryReaderChoices';
import { STORY_TEXT } from './strings';
import styles from './StoryReader.module.css';

interface RowProps {
  line: StoryLine;
  number: number;
  person?: StorySpeaker;
  start: boolean;
  active: boolean;
  answer?: number;
  choose: AnswerChoice;
  onLine: (index:number) => void;
}

const TranscriptLine = memo(function TranscriptLine({ line, number, person, start, active, onLine, answer, choose }: RowProps) {
  const t = useSiteText(STORY_TEXT);
  const response = answer === undefined ? undefined : line.decision?.[answer];
  const show = !!line.decision?.length && (active || !response);
  const rowId = line.rowId ?? number;
  const log = line.stageText?.find(cue => cue.kind === 'sticker' && cue.hideLog !== undefined);
  return <div id={'line-' + rowId} className={styles.line} data-kind={line.kind}
    data-story-hide-log={log?.kind === 'sticker' ? log.hideLog : undefined}
    data-scene={line.scene || undefined} data-current={active || undefined} data-line={active ? rowId : undefined}>
    <span className={styles.number} aria-hidden="true">{number + 1}</span>
    {(start || active && line.speaker) && (person?.icon
      ? <Link className={styles.voice} prefetch={false} href={'/story/people?person=' + encodeURIComponent(person.id)}
        title={t('chapter.person', { name:person.name })}>
        <ContentImg src={person.icon} width={28} height={28} alt="" onError={event => { event.currentTarget.hidden = true; }} />
        {line.speaker}
      </Link>
      : <strong className={styles.voice}>{line.speaker}</strong>)}
    {show ? <div className={styles.responses}>
      {line.caption && <span className={styles.stamp}>{line.caption}</span>}
      <StoryReaderChoices {...{ line, number, answer, choose, active }} />
    </div> : <button type="button" className={'btn-bare ' + styles.jump} aria-current={active ? 'step' : undefined}
      title={t('reader.jump', { number:number + 1 })} onClick={() => {
        if (!window.getSelection()?.toString()) onLine(number);
      }}>
      {line.caption && <span className={styles.stamp}>{line.caption}</span>}
      {response && <span className={styles.change}>{t('reader.changeReply')}</span>}
      <span>{response?.label ?? line.text}</span>
    </button>}
  </div>;
});

const geometry = (pane: Element, passage: Element) => [pane.clientWidth, pane.clientHeight, passage.clientHeight].join('/');
const edge = (pane: Element) => pane.getBoundingClientRect().top + pane.clientTop;

// Record the actual passage at the top, independent of the playing line.
// Round tiny fractional offsets at row boundaries to avoid drifting on
// repeated rotations, particularly on WebKit with fractional line heights.
function anchor(rows: HTMLCollection, top: number) {
  let first = 0, last = rows.length - 1;
  while (first < last) {
    const mid = (first + last) >> 1;
    if (rows[mid].getBoundingClientRect().bottom <= top + 1.5) first = mid + 1;
    else last = mid;
  }
  const rect = rows[first].getBoundingClientRect();
  const fraction = rect.top >= top - 1.5 ? 0 : Math.min(1, (top - rect.top) / Math.max(1, rect.height));
  return { line: first, fraction };
}

export function captureTranscript(): TranscriptPosition | undefined {
  const pane = document.querySelector('[data-reader-transcript]');
  const passage = pane?.firstElementChild;
  const rows = passage?.firstElementChild?.children;
  if (!pane || !passage || !rows?.length) return;
  return { ...anchor(rows, edge(pane)), layout: geometry(pane, passage), scroll: pane.scrollTop };
}

/** Browsing the transcript never turns a page. Keep the passage under the
 * top edge through reflow. A deliberate turn always starts the new line there. */
export default function StoryReaderTranscript({ lines, indices, section, fontSize, index, onLine, children, initialScroll, answers, choose }: {
  initialScroll?: TranscriptPosition;
  answers: StoryAnswers; choose: AnswerChoice; indices: number[];
  lines: StoryLine[]; section: StoryEpisode; fontSize: number; index: number;
  onLine: (line:number) => void; children: ReactNode;
}) {
  const t = useSiteText(STORY_TEXT);
  const article = useRef<HTMLElement>(null);
  const initial = useRef(initialScroll);
  const cast = useMemo(() => new Map(section.cast.map(person => [person.id, person])), [section]);
  useClientLayoutEffect(() => {
    const scroller = article.current;
    const passage = scroller?.firstElementChild;
    const body = passage?.firstElementChild;
    if (!scroller || !body || !passage) return;
    const rows = body.children;
    const saved = initial.current;
    initial.current = undefined;
    let position = saved && rows[saved.line] ? { line: saved.line, fraction: saved.fraction } : { line: index, fraction: 0 };
    let layout = '', pending = 0;
    const reflow = () => {
      const next = geometry(scroller, passage);
      if (layout === next) return false;
      layout = next;
      // Reserve only enough space below the credits to put even the
      // final line flush with the top. Focus mode hides those credits.
      const last = rows[rows.length - 1].getBoundingClientRect();
      const tail = passage.getBoundingClientRect().bottom - last.top;
      scroller.style.setProperty('--rest', Math.max(0, Math.ceil(scroller.clientHeight - tail)) + 'px');
      const rect = rows[position.line].getBoundingClientRect();
      scroller.scrollTop = Math.round(scroller.scrollTop + rect.top - edge(scroller) + rect.height * position.fraction);
      return true;
    };
    const locate = () => {
      pending = 0;
      if (!reflow()) position = anchor(rows, edge(scroller));
    };
    const scroll = () => { if (!pending) pending = requestAnimationFrame(locate); };
    reflow();
    if (saved?.layout === layout) scroller.scrollTop = saved.scroll;
    if (body.contains(document.activeElement) && document.activeElement?.matches('button')) {
      rows[index]?.querySelector('button')?.focus({ preventScroll:true });
    }
    const observer = new ResizeObserver(reflow);
    observer.observe(scroller, { box: 'border-box' });
    observer.observe(passage);
    scroller.addEventListener('scroll', scroll, { passive:true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', scroll);
      cancelAnimationFrame(pending);
    };
  }, [index, indices]);
  return <article data-reader-transcript="" lang="en" aria-label={t('reader.text')} aria-describedby="story-script-hint"
    ref={article} className={styles.transcript} tabIndex={0}>
    <div className={styles.passage}>
      <div className={styles.body} style={{ fontSize }}>
        {lines.map((line, i) => <TranscriptLine key={indices[i]} line={line} number={indices[i]} onLine={onLine} active={i === index}
          answer={answers[indices[i]]} choose={choose}
          person={line.person ? cast.get(line.person) : undefined}
          start={!!line.speaker && (line.scene || lines[i - 1]?.speaker !== line.speaker)} />)}
      </div>
      {children}
    </div>
    <span id="story-script-hint" className="visually-hidden">{t('reader.scriptHint')}</span>
  </article>;
}
