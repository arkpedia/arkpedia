import type { ReactNode } from 'react';

const openingBracket = new Map([[')', '('], [']', '['], ['}', '{']]);

function trimUrl(candidate: string) {
  let href = candidate;
  while (href) {
    const last = href.slice(-1);
    const open = openingBracket.get(last);
    // Keep balanced brackets in paths and queries, but leave prose punctuation outside the link.
    if (!/[.,!?;:]/.test(last) && (!open || href.split(last).length <= href.split(open).length)) break;
    href = href.slice(0, -1);
  }
  return href;
}

function readDestination(text: string, start: number): { end: number; href?: string } {
  let depth = 0;
  let end = start;
  for (; end < text.length; end++) {
    const character = text[end];
    if (/[\s<>"'“”‘’]/.test(character)) break;
    if (character === '(') depth++;
    if (character === ')') {
      if (depth === 0) return { href: text.slice(start, end), end: end + 1 };
      depth--;
    }
  }
  return { end };
}

function isWebUrl(href: string) {
  if (!/^https?:\/\//i.test(href)) return false;
  try {
    return Boolean(new URL(href).hostname);
  } catch {
    return false;
  }
}

export default function SiteUpdateText({ text, newTab = false }: { text: string; newTab?: boolean }) {
  const tokens = /\[([^\]\r\n[]*)\]\(|\bhttps?:\/\/[^\s<>"'“”‘’]+/gi;
  const parts: ReactNode[] = [];
  let end = 0;
  for (let match = tokens.exec(text); match; match = tokens.exec(text)) {
    const label = match[1]?.trim();
    let href: string;
    let linkEnd: number;
    if (match[1] !== undefined) {
      // Skip the candidate's address even if the labeled link is malformed, so it remains plain text.
      const destination = readDestination(text, tokens.lastIndex);
      tokens.lastIndex = destination.end;
      if (!label || !destination.href) continue;
      href = destination.href;
      linkEnd = destination.end;
    } else {
      href = trimUrl(match[0]);
      linkEnd = match.index + href.length;
    }
    if (!isWebUrl(href)) continue;
    parts.push(text.slice(end, match.index),
      <a key={match.index} href={href} target={newTab ? '_blank' : undefined} rel={newTab ? 'noreferrer' : undefined}>{label ?? href}</a>);
    end = linkEnd;
  }
  return <>{parts}{text.slice(end)}</>;
}
