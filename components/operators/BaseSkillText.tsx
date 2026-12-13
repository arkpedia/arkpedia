import { Fragment, useId, useRef, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { highlightStats } from '@/components/ui/HighlightedText';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import type { BaseSkillKeyword } from '@/lib/operators/operatorTypes';

/**
 * A base skill's description with the game's keywords explained: each keyword the game underlines
 * (Closure's Special Order, Worldly Plight, a faction such as Lungmen Guard Department) is
 * underlined here too and opens the game's own definition on hover, keyboard focus or a tap
 * (scripts/imports/import-base-skills.mjs baseSkillKeywords). Numbers keep their highlight.
 */
export default function BaseSkillText({ text, keywords }: { text: string | null | undefined; keywords: readonly BaseSkillKeyword[] | undefined }) {
  if (!text) return null;
  if (!keywords?.length) return <>{highlightStats(text)}</>;
  // Longest first, so a keyword that holds a shorter one is matched whole.
  const ordered = keywords.filter(keyword => keyword.text).sort((a, b) => b.text.length - a.text.length);
  const escaped = ordered.map(keyword => keyword.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = text.split(new RegExp(`(?<![\\p{L}\\p{N}_])(${escaped.join('|')})(?![\\p{L}\\p{N}_])`, 'giu'));
  const used = new Set<string>();
  const nodes: ReactNode[] = parts.map((part, index) => {
    const keyword = index % 2 === 1 ? ordered.find(entry => entry.text.toLowerCase() === part.toLowerCase()) : undefined;
    // The first mention carries the explanation; a repeat reads as plain words.
    if (keyword && !used.has(keyword.term)) {
      used.add(keyword.term);
      return <KeywordTip key={index} keyword={{ ...keyword, text: part }} />;
    }
    return <Fragment key={index}>{highlightStats(part)}</Fragment>;
  });
  return <>{nodes}</>;
}

/**
 * Text whose keywords the game linked itself (a client's record text): each link at its own
 * place, explained in the text's language. The first link of a term carries the explanation,
 * as above.
 */
export type LabelPiece = (value: string, offset: number, tooltip?: ReactNode) => ReactNode;
export function LinkedText({ text, links, lang, piece }: { piece?: LabelPiece; text: string; links: readonly { start: number; length: number; keyword: Omit<BaseSkillKeyword, 'text'> }[]; lang: string }) {
  const nodes: ReactNode[] = [];
  const used = new Set<string>();
  const render: LabelPiece = piece ?? ((part, _offset, tip) => tip ?? highlightStats(part));
  let at = 0;
  links.forEach((link, index) => {
    if (link.start < at) return;
    if (link.start > at) nodes.push(<Fragment key={`t${index}`}>{render(text.slice(at, link.start), at)}</Fragment>);
    const words = text.slice(link.start, link.start + link.length);
    if (used.has(link.keyword.term)) nodes.push(<Fragment key={index}>{render(words, link.start)}</Fragment>);
    else {
      used.add(link.keyword.term);
      const tip = <KeywordTip keyword={{ ...link.keyword, text: words }} lang={lang} />;
      nodes.push(<Fragment key={index}>{render(words, link.start, tip)}</Fragment>);
    }
    at = link.start + link.length;
  });
  if (at < text.length) nodes.push(<Fragment key="end">{render(text.slice(at), at)}</Fragment>);
  return <>{nodes}</>;
}

// Leave time to move into a definition, but dismiss it immediately when
// another keyword takes focus or the pointer moves onto its trigger.
let dismissKeyword: (() => void) | undefined;

function KeywordTip({ keyword, lang }: { keyword: BaseSkillKeyword; lang?: string }) {
  const { open, setOpen, close, buttonRef, menuRef, menuStyle } = useAnchoredPopover(300, 'start', undefined, { consumeEscape: true });
  const id = useId();
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepOpen = () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = null;
    if (dismissKeyword !== close) dismissKeyword?.();
    dismissKeyword = close;
    setOpen(true);
  };
  const leave = () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(close, 150);
  };
  useEffect(() => () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    if (dismissKeyword === close) dismissKeyword = undefined;
  }, [close]);
  const lines = keyword.definition.split('\n').filter(Boolean);
  return <>
    <button ref={buttonRef} type="button" className="btn-bare base-skill-keyword" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-describedby={open ? id : undefined}
      // A tap focuses the button and then clicks it: both open, so the click never shuts what the
      // focus just opened. A tap outside, Escape or leaving the button closes it.
      // Escape on a hovered definition returns focus here while closing it.
      // Do not immediately reopen the definition on that focus event.
      onClick={keepOpen} onFocus={() => { if (!open) keepOpen(); }} onBlur={close}
      onKeyDown={event => { if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}
      // Removing a definition can fire pointerenter on the word underneath a
      // stationary mouse. Only real movement should reopen it after Escape.
      onPointerMove={event => { if (event.pointerType === 'mouse' && (!open || leaveTimer.current)) keepOpen(); }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') leave(); }}>
      {keyword.text}
    </button>
    {open && typeof document !== 'undefined' && createPortal(
      // The tip is drawn outside the paragraph, so it says its language itself.
      <div id={id} ref={menuRef} role="tooltip" lang={lang} onPointerEnter={keepOpen} onPointerLeave={leave} className="base-skill-keyword-tip" style={menuStyle}>
        <b>{keyword.name}</b>
        {lines.map((line, index) => <p key={index}>{line}</p>)}
      </div>, buttonRef.current?.closest('dialog') ?? document.body)}
  </>;
}
