import type { StoryLine } from './nativeStory';
import { storyLanguages, storyLanguageTags } from './readerLanguage';
import { storyChoicePath, type StoryAnswers } from './storyChoices';

export interface OfflineSource {
  /** The original section or its aligned regional text, before name substitution. */
  getLines: () => StoryLine[];
  position: number;
  answers: StoryAnswers;
  tag: string;
  fallback: Set<number>;
}

/** The reader's position is in its visible path. An unanswered choice is
 * marked in place. The source row's text lists every option, so never emit it. */
export function offlineTranscript({ getLines, position, answers, tag, fallback }: OfflineSource) {
  const language = storyLanguages.find(id => storyLanguageTags[id] === tag);
  if (!language) throw Error('Unknown story language');
  const path = storyChoicePath(getLines(), answers);
  if (!Number.isInteger(position) || !path.lines[position]) throw Error('Story position unavailable');
  const rows = path.lines.map((line, i) => {
    const index = path.indices[i];
    const choice = line.kind === 'choice' || !!line.decision;
    const text = choice ? line.decision?.[answers[index]]?.label : line.text;
    return {
      number: index + 1, original: fallback.has(index), choice, text,
      speaker: line.speaker, caption: line.caption,
    };
  });
  return { rows, language, through: rows[position].number, position };
}
type Transcript = ReturnType<typeof offlineTranscript>;
export interface OfflineLabels {
  title: string; section: string; scope: string; range: string;
  choice: string; unanswered: string; english: string;
}

function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/** Only these text fields enter the document. No script, image, source
 * address, reader link, cookie, preference or embedded page state. */
export function offlineHtml(data: Transcript, labels: OfflineLabels, entire = false) {
  const rows = entire ? data.rows : data.rows.slice(0, data.position + 1);
  const tag = storyLanguageTags[data.language];
  const body = rows.map(({ number, original, choice, text, caption, speaker }) => {
    const lead = choice ? labels.choice : speaker;
    const line = text ?? labels.unanswered;
    return `<li value="${number}"${original ? ' lang="en"' : ''}>` +
      (original ? `<small>${escape(labels.english)}</small>` : '') +
      (caption ? `<em>${escape(caption)}</em>` : '') +
      (lead ? `<strong>${escape(lead)}</strong>` : '') +
      `<p>${escape(line)}</p></li>`;
  }).join('\n');
  return `<!doctype html>
<html lang="${tag}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(labels.title)} · ${escape(labels.section)}</title>
<style>
html{color-scheme:light dark;background:Canvas;color:CanvasText}
body{margin:0 auto;padding:clamp(1rem,5vw,3rem);max-width:64ch;font:clamp(1rem,2.6vw,1.2rem)/1.7 system-ui,sans-serif;overflow-wrap:anywhere}
header{padding-bottom:1rem;border-bottom:1px solid currentColor}
h1{margin:.35em 0;font-size:1.5em;line-height:1.2}
ol{padding-inline-start:2.75em;margin:1.5em 0}
li{margin-bottom:1.2em;break-inside:avoid}
li::marker,small{font-size:.78em;font-variant-numeric:tabular-nums}
em,strong,small{display:block}
em,p{white-space:pre-wrap;margin:0}
@media print{html{color-scheme:light}}
</style>
</head>
<body><main>
<header><p>${escape(labels.title)}</p><h1>${escape(labels.section)}</h1><small>${escape(labels.scope)} · ${escape(labels.range)}</small></header>
<ol>
${body}
</ol>
</main></body></html>`;
}

export function offlineFilename(id: string, part: number, data: Transcript, entire = false) {
  if (!/^[a-z0-9_-]{1,100}$/i.test(id) || !Number.isSafeInteger(part) || part < 0) throw Error('Invalid section');
  return `arkpedia-${id}-part-${part + 1}-${data.language}${entire ? '' : '-through-' + data.through}.html`;
}
