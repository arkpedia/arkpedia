import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import type { StoryLine } from '@/lib/story/nativeStory';
import { textPace, textSteps } from '@/lib/story/readerNavigation';
import type { PrintedCard, TextPart, storyTextFrame } from '@/lib/story/storyText';
import { cueTime } from '@/lib/story/storyCueTiming';
import { storyMentions } from '@/lib/story/storyTerms';
import { StoryTerm } from './StoryTerms';
import styles from './StoryReaderText.module.css';

type TextFrame = ReturnType<typeof storyTextFrame>;

function inkStyle(color?:string) {
  if (!color || !/^#[a-f\d]{6}$/i.test(color)) return;
  const dark = parseInt(color.slice(1, 3), 16) + parseInt(color.slice(3, 5), 16) + parseInt(color.slice(5), 16) < 360;
  return { color, ...(dark && { textShadow:'0 0 3px white, 0 0 9px white, 0 0 15px white' }) };
}

/** Fade words or CJK graphemes at the authored pace while keeping wrapping
 * and selectable text fixed. A long passage never holds the next turn. */
export function StoryWords({ part, text, turn, speed, row, lang = 'en', showAt = 0, mentions, preview }: {
  part:TextPart; text:string; turn:boolean; speed:number; row?:number; lang?:string; showAt?:number;
  mentions?:ReturnType<typeof storyMentions>; preview?:boolean;
}) {
  const step = turn ? textPace(part.delay, speed) : 0;
  const matches = mentions ?? (row === undefined ? [] : storyMentions(text, lang));
  if (!part.ink && !step && !matches.length) return text;
  // Splitting around a definition or an ink span must not turn the
  // punctuation at the end of a word into a second, delayed word.
  const tokens = step ? textSteps(text).steps : [];
  let offset = 0, tokenStart = 0, tokenIndex = 0;
  function words(start:number, end:number) {
    if (!step) return text.slice(start, end);
    const rendered:ReactNode[] = [];
    while (tokenStart < end && tokenIndex < tokens.length) {
      const { token, at } = tokens[tokenIndex];
      const next = tokenStart + token.length;
      const fragment = text.slice(Math.max(start, tokenStart), Math.min(next, end));
      offset = at;
      rendered.push(/^\s/.test(fragment) ? fragment :
        <span key={at} data-story-word="" style={{ '--word-at':at * step + 's' } as CSSProperties}>{fragment}</span>);
      if (next > end) break;
      tokenStart = next;
      tokenIndex++;
    }
    return rendered;
  }
  function styled(start:number, end:number) {
    if (!part.ink) return words(start, end);
    const spans:ReactNode[] = [];
    for (const run of part.ink) {
      if (run.end <= start || run.start >= end) continue;
      if (run.start > start) spans.push(words(start, run.start));
      spans.push(<span key={run.start} style={{
        ...inkStyle(run.color), fontWeight:run.bold ? 700 : undefined, fontStyle:run.italic ? 'italic' : undefined,
      }}>{words(Math.max(start, run.start), Math.min(end, run.end))}</span>);
      start = Math.min(end, run.end);
    }
    if (start < end) spans.push(words(start, end));
    return spans;
  }
  const spans:ReactNode[] = [];
  let start = 0;
  const used = new Set<string>();
  for (const mention of matches) {
    if (mention.start > start) spans.push(styled(start, mention.start));
    const copy = styled(mention.start, mention.end);
    const { topic } = mention;
    spans.push(<StoryTerm key={lang + '/' + topic.id + '/' + mention.start} topic={topic} row={row!}
      repeat={used.has(topic.id)} delay={showAt + offset * (step ?? 0)} preview={preview}>{copy}</StoryTerm>);
    used.add(topic.id);
    start = mention.end;
  }
  if (start < text.length) spans.push(styled(start, text.length));
  return <>{spans}</>;
}

export function StoryStamps({ stamps, line, turn }: { stamps:TextFrame['stamps']; line:StoryLine; turn:boolean }) {
  return stamps.map((stamp, i) => {
    // A nonblocking location is a timed overlay. A blocking spell keeps
    // both labels readable through its turn, even if its clear has no wait.
    const start = cueTime(line, { kind:'fade', at:stamp.at });
    const end = cueTime(line, { kind:'fade', at:stamp.until ?? stamp.at });
    const duration = Math.max(0, end - start);
    if (duration > 0 && !turn) return null;
    return <span key={i} className={styles.stamp} data-story-label={stamp.style ?? stamp.kind}
      onAnimationEnd={event => {
        if (event.animationName === 'story-label') event.currentTarget.hidden = true;
      }}
      data-story-stamp={turn && !duration || undefined} data-story-label-timed={turn && duration > 0 || undefined}
      style={{
        '--stamp-at':start + 's',
        '--stamp-hold':duration + 's',
        '--stamp-left':(stamp.x + 640) / 12.8 + '%', '--stamp-top':(360 - stamp.y) / 7.2 + '%',
        '--stamp-scale':stamp.scale ?? 1,
      } as CSSProperties}>
      {stamp.labels.map((label, j) => <span key={j}>{label}</span>)}
    </span>;
  });
}

/** XY and width use the 1280 × 720 text canvas. Fit the resulting boxes
 * between the toolbars, pushing intersecting rows apart after reflow. */
function placeCards(container:HTMLElement, cards:PrintedCard[]) {
  const height = container.clientHeight;
  const boxes = Array.from(container.children, (node, i) => {
    const el = node as HTMLElement;
    return { el, x:el.offsetLeft, width:el.offsetWidth, height:el.offsetHeight, y:cards[i].y / 720 * height };
  }).sort((a, b) => a.y - b.y);
  let bottom = 0;
  for (const [i, box] of boxes.entries()) {
    if (cards.length === 1 && cards[0].kind === 'subtitle') box.y -= box.height / 2;
    for (let j = 0; j < i; j++) {
      const prev = boxes[j];
      if (prev.x + prev.width > box.x && box.x + box.width > prev.x) box.y = Math.max(box.y, prev.y + prev.height + 5);
    }
    bottom = Math.max(bottom, box.y + box.height);
  }
  const lift = Math.min(boxes[0]?.y ?? 0, Math.max(0, bottom - height));
  for (const box of boxes) box.el.style.top = Math.round(box.y - lift) + 'px';
}

interface PrintProps {
  lines:StoryLine[];
  lang:string;
  index:number;
  number:number;
  cards:PrintedCard[];
  script:boolean;
  turn:boolean;
  size:number;
  speed:number;
  label:string;
  initialScroll?:number;
  advance:()=>void;
  exit?:number;
  exitAt?:number;
  showAt?:number;
  overlay?:boolean;
}

// Both dialogue and printed cards can exceed the remaining height when
// the reader increases the type size or rotates a phone.
export function useReaderScroll(initialScroll?:number, cards?:PrintedCard[]) {
  const scroll = useRef<HTMLDivElement>(null);
  const initial = useRef(initialScroll);
  const [overflow, setOverflow] = useState(false);
  const [below, setBelow] = useState(false);
  useClientLayoutEffect(() => {
    const node = scroll.current;
    if (!node) return;
    const check = () => {
      const extra = node.scrollHeight - node.clientHeight;
      setOverflow(extra > 1);
      setBelow(extra - node.scrollTop > 1);
    };
    const position = () => { if (cards) placeCards(node, cards); check(); };
    if (cards) placeCards(node, cards);
    const active = cards && node.querySelector<HTMLElement>('[data-print-current]');
    if (initial.current != null) node.scrollTop = initial.current;
    // Reveal a newly appended part. A tall first paragraph starts at the
    // top and must not jump back when its size changes during a scroll.
    else if (active && (active.previousElementSibling || cards.length > 1)) {
      const offset = active.getBoundingClientRect().top - node.getBoundingClientRect().top;
      if (offset < 0 || offset + active.offsetHeight > node.clientHeight) node.scrollTop += offset;
    }
    check();
    const observer = new ResizeObserver(position);
    observer.observe(node);
    for (const card of node.children) observer.observe(card);
    node.addEventListener('scroll', check, { passive:true });
    return () => { observer.disconnect(); node.removeEventListener('scroll', check); };
  }, [cards]);
  return { scroll, overflow, below };
}

export function StoryPrint({ lines, lang, index, number, cards, script, turn, size, speed, label, initialScroll, advance,
  exit, exitAt, showAt, overlay }:PrintProps) {
  const { scroll, overflow, below } = useReaderScroll(initialScroll, cards);
  const interactive = !script && !overlay && !exit;
  const region = interactive && overflow;
  return <div ref={scroll} className={styles.print} lang={lang} aria-hidden={!interactive || undefined}
    data-below={interactive && below || undefined}
    data-reader-dialogue={interactive ? '' : undefined} data-print-script={script || undefined}
    data-print-overlay={overlay || undefined} data-story-leave-text={exit ? '' : undefined}
    role={region ? 'region' : undefined} tabIndex={interactive ? region ? 0 : -1 : undefined}
    aria-label={region ? label : undefined}
    onClick={interactive ? () => { if (!overflow && !window.getSelection()?.toString()) advance(); } : undefined}
    onAnimationEnd={event => {
      if (exit && event.target === event.currentTarget) event.currentTarget.hidden = true;
    }}
    style={{ '--print-size':(script ? 13 : size) + 'px', '--print-exit':(exit ?? 0) + 's',
      '--print-at':(exitAt ?? 0) + 's' } as CSSProperties}>
    {cards.map(card => {
      const first = card.parts[0];
      const color = first.ink?.find(r => !r.start && r.end >= lines[first.index].text.length)?.color;
      return <p key={card.id} className={styles.card} data-story-sticker={!exit && card.kind === 'sticker' ? card.id : undefined}
        data-story-subtitle={!exit && card.kind === 'subtitle' || undefined} data-print-align={card.alignment}
        style={{
          '--print-x':card.x / 12.8 + '%', '--print-width':Math.min(100, card.width / 12.8) + '%',
          '--print-font':card.size / 12.8 + 'cqw', textAlign:card.alignment,
          ...(card.parts.length === 1 && inkStyle(color)),
        } as CSSProperties}>
        {card.parts.map((part, i) => {
          const current = part.index === index && !exit;
          const animate = !!current && turn;
          return <span className={styles.part} key={part.index} data-print-current={current || undefined}
            data-story-hide-log={part.hideLog}
            data-line={interactive && current ? number : undefined} data-story-card={animate && card.kind || undefined}
            data-story-dialogue-at={animate && showAt || undefined}
            style={{ '--stamp-time':(part.duration ?? .4) + 's', '--text-at':(animate && showAt || 0) + 's',
              marginTop:i && (part.breaks ?? 0) > 1 ? '1em' : undefined } as CSSProperties}>
            <StoryWords part={part} text={lines[part.index].text} turn={animate} speed={speed}
              lang={lang} row={interactive && current ? number : undefined} showAt={showAt} />
          </span>;
        })}
      </p>;
    })}
  </div>;
}
