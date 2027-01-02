import { memo, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ContentImg } from '@/components/content/ContentImage';
import type { StoryLine, StoryEpisode, StorySpeaker, StoryFrame } from '@/lib/story/nativeStory';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { TranscriptPosition } from '@/lib/story/storyTrail';
import type { StoryAnswers } from '@/lib/story/storyChoices';
import type { ReaderOptions } from '@/lib/story/readerSettings';
import { currentLineScroll, scriptPictures } from '@/lib/story/readerScript';
import { panoramaGrid } from '@/lib/story/storyPicture';
import { storyMentions } from '@/lib/story/storyTerms';
import StoryReaderChoices, { type AnswerChoice } from './StoryReaderChoices';
import { Panorama } from './StoryReaderPanels';
import { StoryWords } from './StoryReaderText';
import { StoryTextContext } from './StoryReaderLanguage';
import { STORY_TEXT } from './strings';
import styles from './StoryReader.module.css';

interface RowProps {
  line: StoryLine;
  number: number;
  person?: StorySpeaker;
  portrait:boolean;
  near:boolean;
  english?:StoryLine;
  start: boolean;
  active: boolean;
  answer?: number;
  choose: AnswerChoice;
  onAdvance?: () => void;
  onLine: (index:number) => void;
}

const TranscriptLine = memo(function TranscriptLine({ line, number, person, start, active, onLine, onAdvance, answer, choose, portrait, near, english }: RowProps) {
  const t = useSiteText(STORY_TEXT);
  const { tag, fallback } = useContext(StoryTextContext);
  const original = fallback.has(number);
  const lang = original ? 'en' : tag;
  const parallel = !original ? english : undefined;
  const response = answer === undefined ? undefined : line.decision?.[answer];
  const show = !!line.decision?.length && (active || !response);
  const rowId = line.rowId ?? number;
  const log = line.stageText?.find(cue => cue.kind === 'sticker' && cue.hideLog !== undefined);
  const text = response?.label ?? line.text;
  const translation = answer === undefined ? parallel?.text : parallel?.decision?.[answer]?.label;
  const speaker = start || active && line.speaker;
  const mentions = near && line.kind !== 'choice' && !line.decision && !line.sticker ? storyMentions(text, lang) : [];
  const marked = mentions.length > 0;
  const jumpId = 'jump-to-' + rowId;
  const copy = <>
    {line.caption && <span className={styles.stamp}>{line.caption}</span>}
    {original && <span className={styles.change} data-story-fallback="">{t('reader.en')}</span>}
    {response && <span className={styles.change}>{t('reader.changeReply')}</span>}
    <span>{marked
      ? <StoryWords text={text} row={rowId} lang={lang} mentions={mentions} preview={!active}
        part={{ index:number }} turn={false} speed={0} />
      : text}</span>
    {translation && translation !== text && <span className={styles.parallel} lang="en" data-script-english="">
      {speaker && parallel?.speaker && parallel.speaker !== line.speaker && <b>{parallel.speaker} </b>}
      {translation}
    </span>}
  </>;
  return <div id={'line-' + rowId} className={styles.line} data-kind={line.kind} lang={original ? 'en' : undefined}
    data-story-hide-log={log?.kind === 'sticker' ? log.hideLog : undefined}
    data-scene={line.scene || undefined} data-current={active || undefined} data-line={active ? rowId : undefined}>
    <span className={styles.number} aria-hidden="true">{number + 1}</span>
    {speaker && (person?.icon
      ? <Link className={styles.voice} prefetch={false} href={'/story/people?person=' + encodeURIComponent(person.id)}
        title={t('chapter.person', { name:person.name })}>
        {portrait && <ContentImg src={person.icon} width={28} height={28} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
        {line.speaker}
      </Link>
      : <strong className={styles.voice}>{line.speaker}</strong>)}
    {show ? <div className={styles.responses}>
      {line.caption && <span className={styles.stamp}>{line.caption}</span>}
      <StoryReaderChoices {...{ line, number, answer, choose, active }} english={parallel} />
    </div> : <>
      <button type="button" id={jumpId} className={'btn-bare ' + (marked ? styles.markedJump : styles.jump)}
        aria-current={active ? 'step' : undefined}
      title={onAdvance ? t('reader.nextLine') : t('reader.jump', { number:number + 1 })} onClick={event => {
        if (window.getSelection()?.toString()) return;
        // A tapped history row is about to move down or disappear. Keep
        // arrows on the pane and reserve the row marker for keyboard users.
        const pane = event.detail && event.currentTarget.closest<HTMLElement>('[data-history]');
        if (pane) {
          pane.dataset.readerPointer = '';
          pane.focus({ preventScroll:true });
        } else event.currentTarget.focus({ preventScroll:true });
        if (onAdvance) onAdvance();
        else onLine(number);
      }}>
        {!marked && copy}
      </button>
      {/* A term opens its own definition. Keep that control outside the jump button. */}
      {marked && <label htmlFor={jumpId} className={styles.jump}>{copy}</label>}
    </>}
  </div>;
});

const ScriptPicture = memo(function ScriptPicture({ src, near, panorama, revision }:{
  src:string; near:boolean; panorama?:StoryFrame['panorama']; revision?:string;
}) {
  const t = useSiteText(STORY_TEXT);
  const [failed, setFailed] = useState(false);
  return <div className={styles.scriptPicture} data-script-picture="" onErrorCapture={() => setFailed(true)}>
    {failed ? <span>{t('reader.pictureMissing')}</span> : near && (panorama
      ? <div className={styles.canvas} aria-hidden="true">
        <div className={styles.camera} style={{ transform:panoramaGrid(panorama).transform() }}>
          <Panorama scene={panorama} revision={revision} />
        </div>
      </div>
      : <ContentImg src={src} width={1280} height={720} alt="" referrerPolicy="no-referrer" />)}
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

/** Browsing never turns a page. Keep the current line aligned until a
 * manual scroll, then preserve the actual top passage through reflow. */
export default function StoryReaderTranscript({ lines, indices, section, fontSize, index, onLine, children, initialScroll,
  answers, choose, revision, options, english, setAutomatic, turn, onAdvance }: {
  turn:boolean; onAdvance:() => void;
  initialScroll?: TranscriptPosition;
  revision?:string; options:ReaderOptions; english?:StoryLine[] | null;
  answers: StoryAnswers; choose: AnswerChoice; indices: number[];
  lines: StoryLine[]; section: StoryEpisode; fontSize: number; index: number;
  onLine: (line:number) => void; setAutomatic:(active:boolean) => void; children: ReactNode;
}) {
  const t = useSiteText(STORY_TEXT);
  const { tag, unlinked } = useContext(StoryTextContext);
  const article = useRef<HTMLElement>(null);
  const initial = useRef(initialScroll);
  const free = useRef<{ index:number; indices:number[]; history:boolean; position:ReturnType<typeof anchor> } | undefined>(undefined);
  const [visible, setVisible] = useState({ first:0, last:-1 });
  const [annotated, setAnnotated] = useState({ first:0, last:-1 });
  const cast = useMemo(() => new Map(section.cast.map(person => [person.id, person])), [section]);
  const pictures = useMemo(() => options.scriptPictures !== 'backdropOnly' ? scriptPictures(lines, revision) : undefined,
    [lines, revision, options.scriptPictures]);
  const history = !options.fullScript;
  const placement = history ? 'lineTop' : options.currentLine;
  const current = history ? 0 : index;
  const ordered = history ? lines.slice(0, index + 1).reverse() : lines;
  useClientLayoutEffect(() => {
    const scroller = article.current;
    const passage = scroller?.firstElementChild;
    const body = passage?.firstElementChild;
    if (!scroller || !body || !passage) return;
    const rows = body.children;
    const saved = initial.current;
    initial.current = undefined;
    // A change in placement can realign the playing line. Preserve a
    // manually chosen passage until the reader actually changes lines.
    const prior = free.current;
    let position = saved && rows[saved.line] ? { line:saved.line, fraction:saved.fraction } :
      prior?.index === index && prior.indices === indices && prior.history === history ? prior.position : undefined;
    let layout = '', pending = 0;
    const target = () => {
      const item = rows[current];
      return currentLineScroll(scroller, item.hasAttribute('data-kind') ? item : item.lastElementChild!, placement);
    };
    const selecting = () => {
      const range = window.getSelection();
      return !!range && !range.isCollapsed && (body.contains(range.anchorNode) || body.contains(range.focusNode));
    };
    let held = false;
    // Replacing a term with plain text destroys a browser's selection.
    // Hold annotations while copying, but keep nearby imagery responsive.
    function windowAround(pane:HTMLElement) {
      const top = edge(pane);
      const first = anchor(rows, top).line - 1;
      const last = anchor(rows, top + pane.clientHeight).line + 1;
      const range = (old:typeof visible) => old.first === first && old.last === last ? old : { first, last };
      setVisible(range);
      held = selecting();
      if (!held) setAnnotated(range);
    }
    const release = () => { if (held && !selecting()) windowAround(scroller); };
    const reflow = () => {
      const next = geometry(scroller, passage);
      if (layout === next) return false;
      layout = next;
      // Reserve only enough space below the credits to put even the
      // final line flush with the top. Focus mode hides those credits.
      const last = rows[rows.length - 1].getBoundingClientRect();
      const tail = passage.getBoundingClientRect().bottom - last.top;
      scroller.style.setProperty('--rest', Math.max(0, Math.ceil(scroller.clientHeight - tail)) + 'px');
      if (position) {
        const rect = rows[position.line].getBoundingClientRect();
        scroller.scrollTop = Math.round(scroller.scrollTop + rect.top - edge(scroller) + rect.height * position.fraction);
      } else scroller.scrollTop = target();
      windowAround(scroller);
      return true;
    };
    const locate = () => {
      pending = 0;
      if (!reflow()) {
        position = Math.abs(scroller.scrollTop - target()) < 2 ? undefined : anchor(rows, edge(scroller));
        if (position) setAutomatic(false);
        windowAround(scroller);
      }
    };
    const scroll = () => { if (!pending) pending = requestAnimationFrame(locate); };
    reflow();
    if (saved?.layout === layout) scroller.scrollTop = saved.scroll;
    if (body.contains(document.activeElement) && document.activeElement?.matches('button, [data-story-term]')) {
      rows[current]?.querySelector('button')?.focus({ preventScroll:true });
    }
    const observer = new ResizeObserver(reflow);
    observer.observe(scroller, { box: 'border-box' });
    observer.observe(passage);
    scroller.addEventListener('scroll', scroll, { passive:true });
    document.addEventListener('selectionchange', release);
    return () => {
      free.current = position && { index, indices, history, position };
      observer.disconnect();
      scroller.removeEventListener('scroll', scroll);
      document.removeEventListener('selectionchange', release);
      cancelAnimationFrame(pending);
    };
  }, [index, indices, placement, setAutomatic, history, current]);

  // The chosen route is chronological. Only animate a new forward turn,
  // never an initial deep link, backtrack, reduced-motion turn or restore.
  const previous = useRef(index);
  useClientLayoutEffect(() => {
    const forward = index === previous.current + 1;
    previous.current = index;
    const body = article.current?.firstElementChild?.firstElementChild;
    if (!history || !turn || !forward || !body?.firstElementChild) return;
    const distance = body.firstElementChild.getBoundingClientRect().height;
    const animation = body.animate([{ transform:'translateY(-' + distance + 'px)' }, { transform:'none' }],
      { id:'story-portrait-turn', duration:240, easing:'ease-out' });
    return () => animation.cancel();
  }, [index, history, turn]);
  return <article data-reader-transcript="" data-history={history || undefined} lang={tag} aria-label={t('reader.text')} aria-describedby="story-script-hint"
    ref={article} className={styles.transcript} tabIndex={0} data-highlight={options.highlightLine}>
    <div className={styles.passage}>
      <div className={styles.body} style={{ fontSize }}>
        {ordered.map((line, rowIndex) => {
          const i = history ? index - rowIndex : rowIndex;
          const number = indices[i];
          const near = rowIndex >= visible.first && rowIndex <= visible.last;
          const row = <TranscriptLine key={number} {...{ line, number, onLine, choose }} active={i === index}
            onAdvance={history && i === index ? onAdvance : undefined}
            near={rowIndex >= annotated.first && rowIndex <= annotated.last}
            answer={answers[number]} english={english?.[number]} portrait={options.scriptPortraits}
            person={line.person && !unlinked.has(number) ? cast.get(line.person) : undefined}
            start={!!line.speaker && (history || line.scene || lines[i - 1]?.speaker !== line.speaker)} />;
          const src = pictures?.[i];
          return src ? <div key={number}>
            <ScriptPicture key={src} {...{ src, near, revision }} panorama={line.frame?.panorama} />
            {row}
          </div> : row;
        })}
      </div>
      {children}
    </div>
    <span id="story-script-hint" className="visually-hidden">{t(history ? 'reader.scriptHelp' : 'reader.scriptHint')}</span>
  </article>;
}
