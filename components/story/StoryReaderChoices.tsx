import { useEffect, useRef } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { StoryLine } from '@/lib/story/nativeStory';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { readerKeyBlocked, readerOverlayOpen } from './StoryReaderTools';
import { STORY_TEXT } from './strings';
import styles from './StoryReader.module.css';

export type AnswerChoice = (line: number, option: number) => void;

export default function StoryReaderChoices({ line, number, answer, choose, active, size }: {
  line: StoryLine; number: number; answer?: number; choose: AnswerChoice; active: boolean; size?: number;
}) {
  const t = useSiteText(STORY_TEXT);
  const group = useRef<HTMLDivElement>(null);
  useClientLayoutEffect(() => {
    if (!active || readerOverlayOpen()) return;
    group.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [active, number]);
  useEffect(() => {
    if (!active) return;
    const key = (event: KeyboardEvent) => {
      if (!/^[1-9]$/.test(event.key) || event.shiftKey || event.repeat || readerKeyBlocked(event)) return;
      const option = Number(event.key) - 1;
      if (!line.decision?.[option]) return;
      event.preventDefault();
      choose(number, option);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active, choose, line, number]);

  return <div ref={group} data-reader-choice={number} data-line={size ? number : undefined}
    role="group" aria-label={t('reader.choice')} className={styles.replies} style={{ fontSize: size }}>
    {line.decision?.map(({ label }, option) => <button type="button" className="btn-bare" key={option}
      data-answer={option} aria-pressed={answer === option} aria-keyshortcuts={active && option < 9 ? String(option + 1) : undefined}
      onKeyDown={event => {
        // Space turns pages. It must not implicitly choose the first response.
        if (event.key === ' ' || (event.key === 'Enter' && event.repeat)) event.preventDefault();
        // WebKit can skip buttons entirely when tabbing. Preserve browser
        // navigation at either edge so there is never a focus trap.
        if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
        const sibling = event.shiftKey ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
        if (sibling instanceof HTMLButtonElement) {
          event.preventDefault();
          sibling.focus();
        }
      }}
      onClick={() => choose(number, option)}>
      <span aria-hidden="true">{option + 1}</span>
      <span>{label}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d={answer === option ? 'M3 10l5 5 9-10' : 'M7 4l6 6-6 6'} />
      </svg>
    </button>)}
  </div>;
}
