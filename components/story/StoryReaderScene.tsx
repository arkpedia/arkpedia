import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { ContentImg } from '@/components/content/ContentImage';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { StoryLine, StoryEpisode, StoryStats } from '@/lib/story/nativeStory';
import { STORY_TEXT } from './strings';
import styles from './StoryReader.module.css';
import tools from './StoryReaderTools.module.css';
import { Tool } from './StoryReaderTools';
import { useStoryTurns } from './StoryReaderTurns';
import StoryReaderChoices, { type AnswerChoice } from './StoryReaderChoices';
import StoryReaderPicture from './StoryReaderPicture';

interface Props {
  chapter: StoryStats;
  section: StoryEpisode;
  lines: StoryLine[];
  index: number;
  indices: number[];
  total: number;
  waiting: boolean;
  choose: AnswerChoice;
  answer?: number;
  size: number;
  script: boolean;
  initialScroll?: number;
  turn: boolean;
  seek: (index: number) => void;
  move: (index: number) => void;
  finish: () => void;
  finishLabel: string;
  sources:ReactNode;
  bookmark:ReactNode;
}

function Dialogue({ children, label, advance, initialScroll }: { initialScroll?: number; children: ReactNode; label:string; advance:()=>void }) {
  const scroll = useRef<HTMLDivElement>(null);
  const initial = useRef(initialScroll);
  const [overflow, setOverflow] = useState(false);
  const [below, setBelow] = useState(false);
  useClientLayoutEffect(() => {
    const node = scroll.current;
    if (!node) return;
    if (initial.current) node.scrollTop = initial.current;
    const check = () => {
      const extra = node.scrollHeight - node.clientHeight;
      setOverflow(extra > 1);
      setBelow(extra - node.scrollTop > 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(node);
    if (node.lastElementChild) observer.observe(node.lastElementChild);
    node.addEventListener('scroll', check, { passive:true });
    return () => { observer.disconnect(); node.removeEventListener('scroll', check); };
  }, []);
  return <div className={styles.speech} data-below={below || undefined}>
    <div ref={scroll} data-reader-dialogue="" className={styles.dialogue} lang="en" tabIndex={overflow ? 0 : -1}
      role={overflow ? 'region' : undefined} aria-label={overflow ? label : undefined}
      onClick={event => {
        if (!overflow && !(event.target as Element).closest('a, button, [data-reader-choice]') && !window.getSelection()?.toString()) advance();
      }}>
      {children}
    </div>
  </div>;
}

/** Keep one continuous scene mounted above both the full-screen and script views. */
export default function StoryReaderScene({ chapter, section, lines, index, indices, total, size, script, move, seek, turn, finish, finishLabel, sources, bookmark, initialScroll, waiting, choose, answer }: Props) {
  const t = useSiteText(STORY_TEXT);
  const line = lines[index];
  const number = indices[index];
  const options = !!line.decision?.length;
  const jump = (destination: number) => {
    const next = destination < number ? indices.findLast(n => n <= destination) : indices.find(n => n >= destination);
    if (next !== undefined) seek(next);
  };
  const speaker = section.cast.find(member => member.id === line.person);
  const { stage, advance, last, preventDuplicateTap } = useStoryTurns(index, lines.length, move, finish);
  const label = t('reader.line', { current:number + 1, total });

  return <article ref={stage} aria-label={t('reader.scene')} className={styles.stage + ' ' + tools.dark}
    onClickCapture={preventDuplicateTap}>
    <div className={styles.picture}>
      <StoryReaderPicture {...{ chapter, section, lines, index, turn }} />
      <button type="button" className={'btn-bare ' + styles.turn} aria-label={t('reader.turn')} disabled={waiting} onClick={advance} />
    </div>
    <div className={styles.storyText} data-card={!script && line.card || undefined} data-choosing={!script && options || undefined}>
      <div aria-live="polite" aria-atomic="true">
        {script ? <span className="visually-hidden">
          {options ? null : <>{line.caption} {line.speaker} {line.text}</>}
        </span> : <Dialogue key={number} label={label} advance={advance} initialScroll={initialScroll}>
          {line.caption && <span className={styles.stamp} data-story-stamp={turn || undefined}>{line.caption}</span>}
          {options && <StoryReaderChoices {...{ line, number, answer, choose, size }} active />}
          {line.speaker && (speaker?.icon
            ? <Link className={styles.name} prefetch={false} href={'/story/people?person=' + encodeURIComponent(speaker.id)} title={t('chapter.person', { name:speaker.name })}>
              <ContentImg src={speaker.icon} alt="" width={36} height={36} onError={event => { event.currentTarget.hidden = true; }} />
              {line.speaker}
            </Link>
            : <strong className={styles.name}>{line.speaker}</strong>)}
          {!options && <p style={{ fontSize:size }} data-line={number} data-story-card={turn && line.card || undefined}>{line.text}</p>}
        </Dialogue>}
      </div>
      <div className={styles.lineControls} data-line-controls="">
        <Tool label={t('reader.previousLine')} disabled={!index} icon="prev" onClick={() => move(index - 1)} />
        <input aria-label={t('reader.seek')} aria-valuetext={label} type="range" min={1} max={total}
          className={tools.rail} style={{ '--read': number / Math.max(total - 1, 1) * 100 + '%' } as CSSProperties}
          value={number + 1} onChange={event => jump(Number(event.target.value) - 1)}
          onKeyDown={event => {
            if (waiting && ['ArrowRight', 'ArrowUp'].includes(event.key)) { event.preventDefault(); return; }
            if (last && event.key === 'ArrowRight' && !event.repeat && !event.shiftKey && !event.metaKey && !event.altKey && !event.ctrlKey) {
              event.preventDefault();
              advance();
            }
          }} />
        <span className={styles.position}>
          {script ? <button type="button" className="btn-bare" title={t('reader.current')} aria-label={t('reader.current')}
            onClick={() => {
              const current = document.getElementById('line-' + number);
              const pane = current?.closest<HTMLElement>('[data-reader-transcript]');
              if (pane && current) pane.scrollTop += current.getBoundingClientRect().top -
                pane.getBoundingClientRect().top - pane.clientTop;
            }}>
              {t('reader.episodeOf', { current:number + 1, total })}
          </button> : t('reader.episodeOf', { current:number + 1, total })}
        </span>
        {bookmark}
        <Tool icon="next" disabled={waiting} label={last && !waiting ? finishLabel : t('reader.nextLine')} onClick={advance} />
      </div>
      {!script && <div className={styles.credit}>
        <span>{t('chapter.minutes', { count:section.minutes })}</span>
        <span>{t(line.kind === 'choice' ? 'reader.parallel' : 'reader.hint')}</span>
        {sources}
      </div>}
    </div>
  </article>;
}
