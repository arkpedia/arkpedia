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

function renderInline(text: string, newTab: boolean, allowBold: boolean, keyPrefix = ''): ReactNode[] {
  const tokens = allowBold
    ? /\[([^\]\r\n[]*)\]\(|\bhttps?:\/\/[^\s<>"'“”‘’]+|`([^`\r\n]+)`|\*\*([^*\r\n]+(?:\*(?!\*)[^*\r\n]*)*)\*\*/gi
    : /\[([^\]\r\n[]*)\]\(|\bhttps?:\/\/[^\s<>"'“”‘’]+|`([^`\r\n]+)`/gi;
  const parts: ReactNode[] = [];
  let end = 0;
  for (let match = tokens.exec(text); match; match = tokens.exec(text)) {
    const [, linkLabel, codeText, boldText] = match;
    if (codeText !== undefined) {
      parts.push(text.slice(end, match.index), <code key={`${keyPrefix}c${match.index}`}>{codeText}</code>);
      end = tokens.lastIndex;
      continue;
    }
    if (boldText !== undefined) {
      parts.push(
        text.slice(end, match.index),
        <strong key={`${keyPrefix}b${match.index}`}>{renderInline(boldText, newTab, false, `${keyPrefix}b${match.index}-`)}</strong>,
      );
      end = tokens.lastIndex;
      continue;
    }
    const label = linkLabel?.trim();
    let href: string;
    let linkEnd: number;
    if (linkLabel !== undefined) {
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
    parts.push(
      text.slice(end, match.index),
      <a key={`${keyPrefix}a${match.index}`} href={href} target={newTab ? '_blank' : undefined} rel={newTab ? 'noreferrer' : undefined}>{label ?? href}</a>,
    );
    end = linkEnd;
  }
  if (end < text.length) parts.push(text.slice(end));
  return parts;
}

export default function SiteUpdateText({ text, newTab = false }: { text: string; newTab?: boolean }) {
  return <>{renderInline(text, newTab, true)}</>;
}
