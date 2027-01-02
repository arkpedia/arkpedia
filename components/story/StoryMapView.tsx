import { MapButton } from './StoryTools';
import type { ShelfBook } from './useMangaIndex';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { ContentImg } from '@/components/content/ContentImage';
import { lineDrawing, withManga, type StoryElement, type StoryMap, type StoryText } from '@/lib/story/storyMap';
import dynamic from 'next/dynamic';
import type { StoryLibraryEntry } from '@/lib/story/storyLibrary';
import type { StoryChapters } from '@/lib/story/storyChapters';
import type { ShelfControls } from './StoryLibrary';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { ChapterStatus } from '@/lib/story/storyProgress';
import type { ReaderBookmark } from '@/lib/story/readerBookmarks';
import { STORY_TEXT } from './strings';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { storyMapLabelId } from '@/lib/i18n/recordEditorialText';

/*
 * The Arknights Story Map as its author laid it out (lib/story/storyMap.ts): the board is drawn
 * in its own units inside one box scaled to the zoom, so every picture, line and label keeps its
 * place at any size. Each picture is a link to its story. The board's black is the theme's ink,
 * so it reads on either theme; its colours (the frames, the tags, the dashed lines) are its own.
 *
 * Zoom with the buttons, or Ctrl/⌘ and the wheel (a trackpad's pinch); drag to move around.
 * Below the board, the official comics, each under the section it belongs to (withManga). The List
 * view is the reader's complete library, grouped by reading category, independent of the board.
 */

const RECT = 'M0 0H64V64H0z';
const StoryLibrary = dynamic(() => import('./StoryLibrary'), { ssr: false });
const ink = (color: string | null) => (!color ? 'none' : color.toLowerCase() === '#000000' ? 'var(--text)' : color);
const MAX_SCALE = 1;
const STEP = 1.5;

// Before measurement, fit the server-rendered map to the same viewport as
// measure() below. A guessed zoom moved every label and cover on hydration.
const lengthAt = (value: number, scale: number) => scale ? value * scale : `calc(${value} * var(--story-unit))`;
function boxAt({ x, y, width, height }: { x: number; y: number; width: number; height: number }, scale: number) {
  return { left: lengthAt(x, scale), top: lengthAt(y, scale), width: lengthAt(width, scale), height: lengthAt(height, scale) };
}

/** Only the added manga captions wrap; original board labels keep their authored breaks.
 * Use the same conservative character width as withManga's caption reservation. */
function textLines(text: StoryText, width: number): string[] {
  if (!text.wrap) return text.text.split('\n');
  const limit = Math.max(1, Math.floor(width / (text.size * 0.62)));
  return text.text.split('\n').flatMap(paragraph => {
    const lines = [''];
    for (const word of paragraph.split(/\s+/)) {
      const chunks = word.match(new RegExp(`.{1,${limit}}`, 'gu')) ?? [''];
      for (const chunk of chunks) {
        const last = lines.length - 1;
        if (lines[last] && lines[last].length + chunk.length + 1 > limit) lines.push(chunk);
        else lines[last] += `${lines[last] ? ' ' : ''}${chunk}`;
      }
    }
    return lines;
  });
}

/** Native SVG glyphs share the artwork's coordinate system. HTML font inflation and
 * minimum readable font sizes must not resize labels independently of the diagram. */
function MapText({ element: authored, scale, centered = false }: { element: StoryText & { x: number; y: number; width: number; height: number }; scale: number; centered?: boolean }) {
  // A label that is a nation's or faction's name alone reads by the game's own name for it.
  const officialNames = useOfficialRecordNames();
  const record = useRecordEditorialText('record-story-map');
  const comics = useRecordEditorialText('record-manga');
  const faction = authored.manga ? null : officialNames.faction(authored.text.trim());
  // A comic's title as the comic list words it (record-manga); any other label in the reader's
  // language where translated (record-story-map).
  const worded = faction ? null : authored.manga ? comics(authored.manga, 'title', authored.text) : record(storyMapLabelId(authored.text), 'text', authored.text);
  const element = { ...authored, text: faction ?? worded!.text };
  const { width, height, size, align } = element;
  const lines = textLines(element, width);
  const at = centered || align === 'center' ? width / 2 : align === 'right' ? width : 0;
  const top = centered ? (height - lines.length * size * 1.25) / 2 : 0;
  return <svg className={centered ? 'story-map-label' : 'story-map-text'} role="img" aria-label={element.text} lang={faction ? officialNames.lang : worded!.lang}
    style={boxAt(element, scale)} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
    <text x={at} y={top + size} textAnchor={centered || align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'}
      fontSize={size} fontWeight={element.bold ? 700 : 500} fontStyle={element.italic ? 'italic' : undefined}
      textDecoration={element.underline ? 'underline' : undefined} fill={ink(element.color)} xmlSpace="preserve">
      {lines.map((line, index) => <tspan key={index} x={at} dy={index ? size * 1.25 : 0}>{line || '\u00a0'}</tspan>)}
    </text>
  </svg>;
}

/* Every element is its own positioned box, drawn in the board's order, so what the author put on
   top stays on top: a heart or a star over the cover it marks, a tag over its frame. Positions are
   relative to the board's top left (the caller subtracts its bounds). */

/* A frame or a tag is a rectangle, outlined inside its box as the board draws it; a heart or a
   star is the board's own 64-unit path stretched over its box. */
function Shape({ element, scale }: { element: Extract<StoryElement, { type: 'shape' }>; scale: number }) {
  const { width: w, height: h } = element;
  const stroke = element.stroke ? element.strokeWidth : 0;
  return (
    <svg className="story-map-shape" style={boxAt(element, scale)} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      {element.path === RECT
        ? <rect x={stroke / 2} y={stroke / 2} width={Math.max(0, w - stroke)} height={Math.max(0, h - stroke)}
            rx={Math.min(element.radius, h / 2, w / 2)} fill={ink(element.fill)} stroke={ink(element.stroke)} strokeWidth={stroke} />
        : <path d={element.path} transform={`scale(${w / 64} ${h / 64})`} fill={ink(element.fill)} stroke={ink(element.stroke)}
            strokeWidth={(stroke * 64) / Math.max(w, h)} strokeLinejoin="round" />}
    </svg>
  );
}

/** A connector, in a box around everything it draws padded by its width so nothing is cut: its
 *  shaft, and at an end with a head (lineDrawing) the board's triangle, in the line's colour. */
export function Line({ element, scale = 1 }: { element: Extract<StoryElement, { type: 'line' }>; scale?: number }) {
  const { shaft, heads, box } = lineDrawing(element);
  const { x: left, y: top, width, height } = box;
  const color = ink(element.color);
  return (
    <svg className="story-map-shape story-map-line" style={boxAt(box, scale)} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {shaft && <line x1={shaft.x1 - left} y1={shaft.y1 - top} x2={shaft.x2 - left} y2={shaft.y2 - top} stroke={color}
        strokeWidth={element.width} strokeDasharray={element.dash ? element.dash.map((n) => n * element.width).join(' ') : undefined} />}
      {heads.map((points, index) => (
        <path key={index} className="story-map-head" d={`M${points.map(([x, y]) => `${x - left},${y - top}`).join('L')}Z`}
          fill={color} stroke={color} strokeWidth={element.width} />
      ))}
    </svg>
  );
}

/** Opening a chapter's popup (pages/story.tsx), for a chapter Timo's sections are known for; any
 *  other story links straight into the reader, as before. */
export interface ChapterOpener {
  sections?: StoryChapters;
  manga: ReadonlyMap<string, ShelfBook>;
  has: (story: string | undefined) => boolean;
  open: (story: string) => void;
  bookmarks: ReadonlyMap<string, ReaderBookmark>;
  isRead?: (story: string | undefined) => boolean;
  /** A chapter the reader just marked read in its dialog, for its mark coming on (motion.css, U7). */
  justRead?: (story: string | undefined) => boolean;
  progress?: (story: string | undefined) => ChapterStatus | undefined;
}

/** A story's link: its chapter popup at ?chapter=<group> (a plain click opens it in place, a new
 *  tab gets the page with it open), else the reader in a new tab. */
export function storyLinkProps(link: { url: string | null; story?: string }, chapters: ChapterOpener) {
  if (link.story && chapters.has(link.story)) {
    const story = link.story;
    return { href: `/story?chapter=${encodeURIComponent(story)}`, onClick: (event: React.MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      chapters.open(story);
    } };
  }
  return { href: link.url ?? undefined, target: '_blank', rel: 'noopener noreferrer' };
}

function Picture({ element, chapters, scale }: { element: Extract<StoryElement, { type: 'picture' }>; chapters: ChapterOpener; scale: number }) {
  const officialNames = useOfficialRecordNames();
  const t = useSiteText(STORY_TEXT);
  const officialStories = useOfficialStoryTitles();
  const comic = chapters.manga.get(element.id);
  const storyTitle = element.link?.story ? officialStories.group(element.link.story) : undefined;
  const fallback = element.link?.story && officialStories.explicitLanguage ? element.link.title
    : element.link?.title && officialNames.eventName(element.link.title);
  const title = comic?.title.text ?? storyTitle ?? (fallback || t('map.untitled'));
  const style = { ...boxAt(element, scale), outlineWidth: lengthAt(12, scale), outlineOffset: lengthAt(6, scale) };
  const art = element.image
    ? <ContentImg src={`/${element.image}`} alt="" draggable={false} />
    : <MapText element={{ x: 0, y: 0, width: element.width, height: element.height, text: title, size: 52, color: '#000000', align: 'center', bold: false, italic: false, underline: false, wrap: true }} scale={scale} centered />;
  if (!element.link?.url) return <span className="story-map-picture is-plain" style={style} title={title} role="img" aria-label={title}>{art}</span>;
  const inPopup = !!element.link.story && chapters.has(element.link.story);
  const read = comic ? comic.status.kind === 'read' : chapters.isRead?.(element.link.story);
  const props = comic ? { href: comic.url } : storyLinkProps(element.link, chapters);
  const label = t(comic ? 'manga.cover' : inPopup ? 'map.chapters' : 'map.newTab', { title });
  return <a className={`story-map-picture${read ? ' is-read' : ''}`} style={style} data-just-read={(read && chapters.justRead?.(element.link.story)) || undefined} {...props} title={title} aria-label={`${label}${read ? t('map.read') : ''}`} draggable={false}>{art}{read && <svg className="story-map-read-mark" style={{ top: 16 * scale }} width={72 * scale} height={72 * scale} viewBox="0 0 72 72" fill="none" stroke="currentColor" strokeWidth="8" aria-hidden="true"><path d="M16 38 29 51 56 20" /></svg>}</a>;
}

export default function StoryMapView({ map, chapters, library, filters, onMap, view = 'map' }: { onMap: () => void; filters: ShelfControls; map: StoryMap; chapters: ChapterOpener; library: StoryLibraryEntry[]; view?: 'map' | 'list' }) {
  const board = useMemo(() => withManga(map), [map]);
  const t = useSiteText(STORY_TEXT);
  const { bounds } = board;
  // Retain the authored coordinates. On a short display the complete board
  // would reduce even the main episodes to sub-24px tap targets.
  const openingStory = useMemo(() => {
    const links = board.elements.filter((el): el is Extract<StoryElement, { type: 'picture' }> => el.type === 'picture' && !!el.link?.url);
    const first = links.find(el => el.link?.story === 'main_0') ?? links[0];
    const smallest = Math.min(...links.map(el => Math.min(el.width, el.height)).filter(size => size > 0));
    return first ? { y: first.y - bounds.y, height: first.height,
      legible: Math.min(MAX_SCALE, 24.5 / smallest) } : undefined;
  }, [board, bounds.y]);
  const viewport = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0);
  const [opening, setOpening] = useState(0);
  const [openingHeight, setOpeningHeight] = useState(0);
  const [scale, setScale] = useState<number | null>(null);
  const shown = scale === null ? opening : Math.max(fit, Math.min(MAX_SCALE, scale));
  const live = useRef({ fit, shown });
  live.current = { fit, shown };
  const isFull = useRef(false);
  // Where to keep in view across a zoom: a board point and where it sits in the viewport.
  const anchor = useRef<{ bx: number; by: number; vx: number; vy: number } | null>(null);
  // Preserve the exact board anchor across consecutive wheel ticks at the same cursor
  // position so integer scrollLeft/scrollTop rounding cannot accumulate drift.
  const wheelFocus = useRef<{ bx: number; by: number; vx: number; vy: number; left: number; top: number } | null>(null);

  /* Fit keeps the complete board in frame. In portrait, open to the full
     height of the viewport and pan laterally as in native fullscreen. */
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    // Leave one CSS pixel clear so rounding cannot repeatedly add/remove a scrollbar.
    const measure = () => {
      const byHeight = Math.min(MAX_SCALE, (element.clientHeight - 1) / bounds.height);
      const fit = Math.min(byHeight, (element.clientWidth - 1) / bounds.width);
      setFit(fit); setOpeningHeight(element.clientHeight);
      const overview = element.clientHeight > element.clientWidth ? byHeight : fit;
      setOpening(Math.max(overview, openingStory?.legible ?? 0));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [bounds.width, bounds.height, view, openingStory]);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !openingStory || scale !== null || !opening) return;
    // A compact landscape phone would otherwise show only the legend.
    const bottom = (openingStory.y + openingStory.height) * opening;
    el.scrollTop = bottom + 14 > openingHeight ? Math.max(0, (openingStory.y + openingStory.height / 2) * opening - openingHeight / 2) : 0;
  }, [openingStory, opening, openingHeight, scale, view]);

  const zoomTo = useCallback((next: number, at?: { vx: number; vy: number }) => {
    const element = viewport.current;
    if (!element) return;
    const { fit: currentFit, shown: currentShown } = live.current;
    const clamped = Math.min(MAX_SCALE, Math.max(currentFit, next));
    if (clamped === currentShown) return;
    const vx = at?.vx ?? element.clientWidth / 2;
    const vy = at?.vy ?? element.clientHeight / 2;
    anchor.current = { bx: (element.scrollLeft + vx) / currentShown, by: (element.scrollTop + vy) / currentShown, vx, vy };
    wheelFocus.current = null;
    flushSync(() => setScale(clamped));
  }, []);

  // After a zoom, scroll so the anchored board point is back where it was in the viewport.
  useLayoutEffect(() => {
    const element = viewport.current;
    const point = anchor.current;
    if (!element || !point) return;
    anchor.current = null;
    element.scrollLeft = point.bx * shown - point.vx;
    element.scrollTop = point.by * shown - point.vy;
  }, [shown]);

  // Ctrl/⌘ + wheel (and a trackpad's pinch, which arrives as one) zooms around the pointer;
  // in full screen, plain wheel also zooms since the page behind it is not scrolling.
  useEffect(() => {
    const element = viewport.current;
    if (!element || view !== 'map') return;
    const onWheel = (event: WheelEvent) => {
      if (!isFull.current && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const { fit: currentFit, shown: currentShown } = live.current;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      const delta = Math.max(-200, Math.min(200, event.deltaY * unit));
      const clamped = Math.min(MAX_SCALE, Math.max(currentFit, currentShown * Math.exp(-delta / 300)));
      if (clamped === currentShown) return;
      const rect = element.getBoundingClientRect();
      const vx = event.clientX - rect.left - element.clientLeft;
      const vy = event.clientY - rect.top - element.clientTop;
      const prev = wheelFocus.current;
      const reuse = prev
        && Math.abs(vx - prev.vx) < 0.5
        && Math.abs(vy - prev.vy) < 0.5
        && Math.abs(element.scrollLeft - prev.left) <= 1
        && Math.abs(element.scrollTop - prev.top) <= 1;
      const bx = reuse ? prev.bx : (element.scrollLeft + vx) / currentShown;
      const by = reuse ? prev.by : (element.scrollTop + vy) / currentShown;
      anchor.current = { bx, by, vx, vy };
      flushSync(() => setScale(clamped));
      const expectedLeft = bx * clamped - vx;
      const expectedTop = by * clamped - vy;
      const clampedByEdge = Math.abs(element.scrollLeft - expectedLeft) > 1.5
        || Math.abs(element.scrollTop - expectedTop) > 1.5;
      wheelFocus.current = clampedByEdge ? null : { bx, by, vx, vy, left: element.scrollLeft, top: element.scrollTop };
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [view]);

  // Keep native one-finger scrolling, but own two-finger zoom inside this viewport.
  // These listeners stay registered during a pinch; rebuilding them on every scale
  // change would discard the gesture's starting distance and board anchor.
  const touchMoved = useRef(false);
  useEffect(() => {
    const element = viewport.current;
    if (!element || view !== 'map') return;
    let pinch: { distance: number; scale: number; bx: number; by: number } | null = null;
    let first: { x: number; y: number } | null = null;
    let frame = 0;
    let pending: { scale: number; bx: number; by: number; vx: number; vy: number } | null = null;
    const paint = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      const point = pending;
      pending = null;
      if (!point) return;
      if (point.scale === live.current.shown) {
        element.scrollLeft = point.bx * point.scale - point.vx;
        element.scrollTop = point.by * point.scale - point.vy;
      } else {
        // Size and scroll must reach the screen together. Scrolling the old-sized
        // board first produces a visible jump (and may clamp against its old edge).
        anchor.current = point;
        flushSync(() => setScale(point.scale));
      }
    };
    const metrics = (event: TouchEvent) => {
      const [a, b] = [event.touches[0], event.touches[1]];
      const rect = element.getBoundingClientRect();
      return { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        vx: (a.clientX + b.clientX) / 2 - rect.left - element.clientLeft,
        vy: (a.clientY + b.clientY) / 2 - rect.top - element.clientTop };
    };
    const beginPinch = (event: TouchEvent) => {
      const { distance, vx, vy } = metrics(event);
      const scale = live.current.shown;
      wheelFocus.current = null;
      pinch = { distance: Math.max(1, distance), scale,
        bx: (element.scrollLeft + vx) / scale, by: (element.scrollTop + vy) / scale };
      touchMoved.current = true;
      first = null;
    };
    const start = (event: TouchEvent) => {
      if (event.touches.length >= 2) { event.preventDefault(); beginPinch(event); }
      else if (event.touches.length) {
        touchMoved.current = false;
        first = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      }
    };
    const move = (event: TouchEvent) => {
      if (event.touches.length < 2) {
        if (first && event.touches.length && Math.hypot(event.touches[0].clientX - first.x, event.touches[0].clientY - first.y) >= 5) touchMoved.current = true;
        return;
      }
      event.preventDefault();
      if (!pinch) { beginPinch(event); return; }
      const { distance, vx, vy } = metrics(event);
      const next = Math.min(MAX_SCALE, Math.max(live.current.fit, pinch.scale * distance / pinch.distance));
      // Coalesce high-frequency touch samples; only the latest size and midpoint
      // are painted, once per display frame, with no intermediate scroll position.
      pending = { scale: next, bx: pinch.bx, by: pinch.by, vx, vy };
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const end = (event: TouchEvent) => {
      paint();
      pinch = null;
      if (event.touches.length >= 2) beginPinch(event);
      else first = event.touches.length ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
    };
    const cancel = () => { paint(); pinch = null; first = null; };
    element.addEventListener('touchstart', start, { passive: false });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', end);
    element.addEventListener('touchcancel', cancel);
    window.addEventListener('blur', cancel);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('touchstart', start);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', end);
      element.removeEventListener('touchcancel', cancel);
      window.removeEventListener('blur', cancel);
    };
  }, [view]);

  /* Drag to move, with a mouse (touch already pans the box). A drag that moved is not a click,
     so letting go over a picture does not open it. */
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') touchMoved.current = false;
    if (event.pointerType !== 'mouse' || event.button !== 0 || !viewport.current) return;
    drag.current = { x: event.clientX, y: event.clientY, left: viewport.current.scrollLeft, top: viewport.current.scrollTop, moved: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    const element = viewport.current;
    if (!state || !element) return;
    const dx = event.clientX - state.x, dy = event.clientY - state.y;
    if (!state.moved && Math.hypot(dx, dy) < 5) return;
    state.moved = true;
    element.classList.add('is-dragging');
    element.scrollLeft = state.left - dx;
    element.scrollTop = state.top - dy;
  };
  const endDrag = () => {
    viewport.current?.classList.remove('is-dragging');
    // Cleared after this event's click, which checks it.
    setTimeout(() => { drag.current = null; }, 0);
  };

  /* Full screen: the map and its controls fill the screen. Where the browser grants it to an
     element (not iOS Safari, which grants it to <video> only) it is the real thing, and Esc or the
     browser's own control leaves it; elsewhere the map fills the window, over the page, until the
     button or Esc closes it. The state follows fullscreenchange, not the click, so leaving by Esc
     puts the button back. The diagram now occupies a fixed viewport row.
     It must not reserve extra document height on orientation changes. */
  const frame = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState<'native' | 'window' | null>(null);
  isFull.current = full !== null;
  useEffect(() => {
    const sync = () => setFull((state) => (document.fullscreenElement === frame.current ? 'native' : state === 'native' ? null : state));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFull = () => {
    if (full === 'native') { void document.exitFullscreen().catch(() => {}); return; }
    if (full === 'window') { setFull(null); return; }
    const element = frame.current;
    if (!element) return;
    if (document.fullscreenEnabled && element.requestFullscreen) void element.requestFullscreen().catch(() => setFull('window'));
    else setFull('window');
  };
  const backToTerra = async () => {
    // Native fullscreen keeps focus in its element until it has exited.
    // The window fallback restores the body on unmount.
    if (document.fullscreenElement === frame.current) await document.exitFullscreen().catch(() => {});
    onMap();
  };
  /* Entering or leaving shows the whole board again, except on a portrait screen in full screen:
     there the landscape board would be a strip across the middle, so it starts at the screen's
     full height and pans sideways. The window form also takes Esc, and holds the page still. */
  useLayoutEffect(() => {
    wheelFocus.current = null;
    setScale(null);
    if (full !== 'window') return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setFull(null); };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKey); };
  }, [full, bounds.height]);

  const atFit = shown <= fit + 1e-6;
  const boardSize = { width: lengthAt(bounds.width, shown), height: lengthAt(bounds.height, shown) };
  const fitStyle = shown ? boardSize : { ...boardSize,
    '--story-fit': `min(${MAX_SCALE}px, (100cqw - 1px) / ${bounds.width}, (100cqh - 1px) / ${bounds.height})`,
  } as CSSProperties;
  return (
    <div>
    <div ref={frame} className={`story-map-frame${full ? ' is-full' : ''}${full === 'window' ? ' is-window' : ''}`}>
      {view === 'map' && <div className="story-map-toolbar">
        {full && <MapButton immersive onMap={backToTerra} />}
        <div className="story-map-zoom" role="group" aria-label={t('map.zoom')}>
          <button type="button" className="btn-bare story-map-zoom-button" onClick={() => zoomTo(shown / STEP)} disabled={atFit} aria-label={t('map.zoomOut')}>−</button>
          <button type="button" className="btn-bare story-map-zoom-button" onClick={() => zoomTo(fit)} disabled={atFit}>{t('map.fit')}</button>
          <button type="button" className="btn-bare story-map-zoom-button" onClick={() => zoomTo(shown * STEP)} disabled={shown >= MAX_SCALE} aria-label={t('map.zoomIn')}>+</button>
        </div>
        <button type="button" className="btn-bare story-map-full" onClick={toggleFull} aria-pressed={!!full}
          aria-label={t(full ? 'map.exitFull' : 'map.full')} title={t(full ? 'map.exitFull' : 'map.full')}>
          <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={full ? 'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6' : 'M9 3H3v6m12-6h6v6M9 21H3v-6m12 6h6v-6'} />
          </svg>
          <span>{t(full ? 'map.exitFull' : 'map.full')}</span>
        </button>
      </div>}
      {view === 'map' ? (
        <div ref={viewport} className="story-map-viewport" onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={endDrag} onPointerCancel={endDrag} onPointerLeave={endDrag}
          onClickCapture={(event) => { if (drag.current?.moved || (touchMoved.current && event.detail !== 0)) { event.preventDefault(); event.stopPropagation(); } }}>
          <div className="story-map-sizer" style={fitStyle}>
            {/* Paint each element at its displayed size, with no large transformed
                surface and no CSS zoom that can scale HTML text differently on iOS. */}
            <div className="story-map-board" style={boardSize}>
              {board.elements.map((element, index) => {
                if (element.type === 'line') {
                  return <Line key={index} scale={shown} element={{ ...element, x1: element.x1 - bounds.x, y1: element.y1 - bounds.y, x2: element.x2 - bounds.x, y2: element.y2 - bounds.y }} />;
                }
                const at = { left: element.x - bounds.x, top: element.y - bounds.y };
                if (element.type === 'text') {
                  return <MapText key={index} element={{ ...element, x: at.left, y: at.top }} scale={shown} />;
                }
                if (element.type === 'shape') {
                  const shape = { ...element, x: at.left, y: at.top };
                  return element.label
                    ? <Fragment key={index}><Shape element={shape} scale={shown} /><MapText element={{ ...shape, ...element.label }} scale={shown} centered /></Fragment>
                    : <Shape key={index} element={shape} scale={shown} />;
                }
                return <Picture key={index} element={{ ...element, x: at.left, y: at.top }} chapters={chapters} scale={shown} />;
              })}
            </div>
          </div>
        </div>
      ) : (
        <StoryLibrary entries={library} map={map} chapters={chapters} filters={filters} />
      )}
    </div>
    </div>
  );
}
