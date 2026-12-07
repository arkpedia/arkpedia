import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AdminImpact } from './adminViews';
import styles from './AdminKit.module.css';

const IMPACT: Record<AdminImpact, { label: string; title: string }> = {
  instant: { label: 'Live at once', title: 'A save here reaches readers immediately.' },
  minutes: { label: 'Live in ~2 min', title: 'A save here reaches readers within about two minutes.' },
  staged: { label: 'Staged release', title: 'Nothing here is live until a release is published.' },
};

/** When a save in this view reaches readers, at a glance. */
export function ImpactBadge({ impact }: { impact: AdminImpact }) {
  const { label, title } = IMPACT[impact];
  return <span className={styles.impact} data-impact={impact} title={title}>
    <span className={`${styles.dot} ${styles.impactDot}`} aria-hidden="true" />{label}
  </span>;
}

export type PillTone = 'live' | 'waiting' | 'edited' | 'muted' | 'danger';

/** A small state word: Edited, Draft, Live. */
export function StatusPill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return <span className={styles.pill} data-tone={tone}>{children}</span>;
}

/** A grey block the size of the content it stands in for, while that content loads. */
export function Skeleton({ width, height, className }: { width?: number | string; height: number | string; className?: string }) {
  return <span className={`${styles.skeleton}${className ? ` ${className}` : ''}`} style={{ width, height }} data-admin-skeleton aria-hidden="true" />;
}

/** What a view shows before there is anything to show: what it is for and the next step. */
export function EmptyState({ title, children, art }: { title: string; children?: ReactNode; art?: ReactNode }) {
  return <div className={styles.empty}>
    {art && <div className={styles.emptyArt} aria-hidden="true">{art}</div>}
    <strong>{title}</strong>
    {children && <p>{children}</p>}
  </div>;
}

interface SaveBarProps {
  /** Whether there are unpublished edits. The bar is always drawn, so using an editor
   *  never moves it; this only changes what it says and which buttons are live. */
  dirty: boolean;
  saving: boolean;
  /** Set for a moment after a successful save, to confirm it where the editor was looking. */
  saved?: boolean;
  /** What is unpublished: "Skill 3 · Twilight". */
  subject: ReactNode;
  impact?: AdminImpact;
  /** The publishing button's words. It submits the surrounding form. */
  saveLabel: string;
  savingLabel?: string;
  onDiscard: () => void;
  discardLabel?: string;
  /** Names the form to submit when the bar is rendered outside it. */
  form?: string;
  disabled?: boolean;
}

/**
 * The bar every editor ends in: what is unpublished, Discard, and the one publishing
 * button, always in the same place at the bottom of the view. It stays in the layout
 * (never fixed over content), sticking to the bottom edge while the form is taller than
 * the window.
 */
export function SaveBar({ dirty, saving, saved = false, subject, impact, saveLabel, savingLabel = 'Publishing…', onDiscard, discardLabel = 'Discard edits', form, disabled = false }: SaveBarProps) {
  const state = saving ? 'saving' : dirty ? 'dirty' : saved ? 'saved' : 'clean';
  // The wash plays each time a save lands. Its hook comes off when it ends: an animation
  // left on the bar would run again each time its view is shown after being hidden.
  // A bar that is first drawn already saved (its skill was opened again) stays quiet.
  const [wash, setWash] = useState(false);
  const drawn = useRef(false);
  useEffect(() => {
    if (drawn.current) setWash(state === 'saved');
    drawn.current = true;
  }, [state]);
  return <div className={styles.saveBar} data-admin-save-bar data-admin-wash={(wash && state === 'saved') || undefined} data-state={state}
    onAnimationEnd={event => { if (event.animationName === 'admin-saved-wash') setWash(false); }}>
    <div className={styles.saveBarText}>
      {state === 'saved' ? <>
        <svg className={styles.saveBarCheck} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path data-admin-check d="m5 12.500 4.500 4.500L19 7.500" /></svg>
        <span><strong>Published</strong> · {subject}</span>
      </> : state === 'clean' ? <span className={styles.saveBarIdle}>No unpublished edits · {subject}</span> : <>
        <span className={`${styles.dot} ${styles.saveBarDot}`} data-admin-dot aria-hidden="true" />
        <span><strong>{saving ? savingLabel : 'Unpublished edits'}</strong> · {subject}</span>
      </>}
    </div>
    <div className={styles.saveBarActions}>
      {impact && state !== 'saved' && <ImpactBadge impact={impact} />}
      <button type="button" className="ghost btn-sm" disabled={!dirty || saving} onClick={onDiscard}>{discardLabel}</button>
      <button type="submit" form={form} className="primary btn-sm" disabled={!dirty || saving || disabled}>{saving ? savingLabel : saveLabel}</button>
    </div>
  </div>;
}
