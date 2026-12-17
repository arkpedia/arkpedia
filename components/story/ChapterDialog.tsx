import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import { chapterRows, readerLink, type Section } from '@/lib/story/storyChapters';
import type { StoryLink } from '@/lib/story/storyMap';
import { useState, type CSSProperties } from 'react';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { useStoryWords } from './useStoryWords';
import { chapterProgress, readStoryProgress, setStoryPart, useStoryProgress, writeStoryProgress } from '@/lib/story/storyProgress';

/*
 * One chapter of the Story map, section by section, before reading it in Timo's reader: each
 * stage with its Before and After side by side (myrtle.moe's layout, the maintainer's choice),
 * and a story with neither on a row of its own. Every button opens that section in the reader,
 * in a new tab. The page opens it at /story?chapter=<group>, so a chapter can be linked.
 *
 * The chapter's cover is shown whole, beside the chapter's line from 720px and centred above it on
 * a phone (the maintainer's choice, 2026-12-17), at the board's own shape: `ratio` is its box's
 * width over height on the map, which is the picture's (the board's covers are 384px tall at most,
 * mostly portrait). Cropping them to a strip across the top cut off most of each one and blew it up
 * twice over; the ratio also holds the cover's place before it loads.
 * Chapters absent from the board use their library cover in a reserved square;
 * object-fit keeps the whole cover visible without cropping it.
 */
export default function ChapterDialog({ link, image, sections, onClose, onMark }: { link: StoryLink & { url: string; story: string }; image: { src: string; ratio: number } | null; sections: Section[]; onClose: () => void;
  /** Called as the reader marks a part, before it is saved: the page notes whether the chapter
   *  was read then, to show the map's mark come on once the dialog closes. */
  onMark?: () => void }) {
  const progress = useStoryProgress();
  const officialNames = useOfficialRecordNames();
  const officialStories = useOfficialStoryTitles();
  const title = officialStories.group(link.story);
  const words = useStoryWords();
  const { t } = words;
  const { status, next } = chapterProgress(progress, link.story, sections);
  const [note, setNote] = useState('');
  /* The parts the reader's last press marked, whose checks stamp in (styles/core/motion.css,
     U7); `all` when Mark all read did it, which runs them down the rows. Never the parts read
     already when the dialog opened, which are simply drawn checked. */
  const [justMarked, setJustMarked] = useState<{ parts: number[]; all: boolean }>({ parts: [], all: false });
  const isRead = (index: number) => !!progress[link.story]?.includes(index);
  const marked = (index: number) => (justMarked.parts.includes(index) ? (justMarked.all ? 'all' : 'one') : undefined);
  function mark(index: number, read: boolean) {
    onMark?.();
    setJustMarked({ parts: read && !isRead(index) ? [index] : [], all: false });
    try { writeStoryProgress(setStoryPart(readStoryProgress(window.localStorage), link.story, index, read)); setNote(''); }
    catch { setNote(t('chapter.saveFailed')); }
  }
  const rows = chapterRows(sections);
  const parts = new Map(sections.map(part => [part[0], part]));
  const stages = rows.filter((row) => row.before !== undefined || row.after !== undefined).length;
  const open = (index: number, label: string, kind: string) => (
    <span className={`story-chapter-part story-chapter-${kind}`}>
      <button type="button" className="btn-bare btn-icon story-read-check" aria-label={t('chapter.mark', { label, state: t(isRead(index) ? 'chapter.markUnread' : 'chapter.markRead') })} aria-pressed={isRead(index)}
        data-just-marked={marked(index)}
        onClick={() => { onMark?.(); try { const latest = readStoryProgress(window.localStorage); setJustMarked({ parts: latest[link.story]?.includes(index) ? [] : [index], all: false }); writeStoryProgress(setStoryPart(latest, link.story, index, !latest[link.story]?.includes(index))); setNote(''); } catch { setNote(t('chapter.saveFailed')); } }}><span aria-hidden="true">✓</span></button>
      <a className="ghost btn-sm" href={readerLink(link.url, index)} target="_blank" rel="noopener noreferrer"
        onClick={() => mark(index, true)} onAuxClick={event => { if (event.button === 1) mark(index, true); }}
        aria-label={t('chapter.opens', { label })}>{t(kind === 'read' ? 'chapter.readButton' : kind === 'before' ? 'chapter.before' : 'chapter.after')}</a>
    </span>
  );
  return (
    <ImportDialog title={title ?? officialNames.eventName(link.title)} titleLang={title ? officialStories.lang : undefined} className="story-chapter-dialog" onClose={onClose}>
      <div className="story-chapter-top">
        {image && <ContentImg className="story-chapter-art" src={image.src} alt="" style={{ aspectRatio: String(image.ratio) }} />}
        <div className="story-chapter-head">
          <span className="hint">{stages ? t('chapter.stages', { count: stages }) : ''}{t('chapter.parts', { count: sections.length })}</span>
          <div className="story-chapter-actions">
            <a className="primary btn-sm" href={readerLink(link.url, next)} target="_blank" rel="noopener noreferrer"
              onClick={() => mark(next, true)} onAuxClick={event => { if (event.button === 1) mark(next, true); }}>{t(status.kind === 'read' ? 'chapter.readAgain' : 'chapter.continue')} <span aria-hidden="true">↗</span></a>
            <span className="hint" role="status">{words.progress(status)}</span>
            <div className="story-chapter-bulk">
            <button type="button" className="ghost btn-sm" onClick={() => {
              onMark?.();
              try {
                const latest = readStoryProgress(window.localStorage);
                setJustMarked({ parts: sections.map(([index]) => index).filter((index) => !latest[link.story]?.includes(index)), all: true });
                writeStoryProgress({ ...latest, [link.story]: [...new Set([...(latest[link.story] ?? []), ...sections.map(([index]) => index)])] });
                setNote('');
              } catch { setNote(t('chapter.saveFailed')); }
            }}>{t('chapter.markAllRead')}</button>
            <button type="button" className="ghost btn-sm" onClick={() => {
              setJustMarked({ parts: [], all: false });
              try { const next = { ...readStoryProgress(window.localStorage) }; delete next[link.story]; writeStoryProgress(next); setNote(''); }
              catch { setNote(t('chapter.saveFailed')); }
            }}>{t('chapter.markAllUnread')}</button>
            </div>
          </div>
        </div>
      </div>
      <ol className="story-chapter-rows">
        {rows.map((row, rowIndex) => {
          const part = parts.get(row.read ?? row.before ?? row.after ?? -1);
          const official = part ? officialStories.section(link.story, part[1], part[2]) : undefined;
          const name = official ?? row.name;
          const label = `${row.code ? `${row.code} ` : ''}${name}`;
          const indices = [row.read, row.before, row.after].filter((index): index is number => index !== undefined);
          const done = indices.every(isRead);
          return (
            <li key={`${row.code}-${row.name}-${row.before ?? row.after ?? row.read}`} className={`story-chapter-row${done ? ' is-read' : ''}`}
              data-just-marked={indices.some((index) => justMarked.parts.includes(index)) || undefined}
              style={{ '--row-i': rowIndex } as CSSProperties}>
              {row.code ? <span className="story-chapter-code">{row.code}</span> : <span className="story-chapter-code is-empty" aria-hidden="true" />}
              <span className="story-chapter-name" lang={official ? officialStories.lang : 'en'}>{name}</span>
              <span className="story-chapter-buttons">
                {row.read !== undefined && open(row.read, label, 'read')}
                {row.before !== undefined && open(row.before, t('chapter.beforeLabel', { label }), 'before')}
                {row.after !== undefined && open(row.after, t('chapter.afterLabel', { label }), 'after')}
              </span>
            </li>
          );
        })}
      </ol>
      {note && <p className="hint" role="status">{note}</p>}
    </ImportDialog>
  );
}
