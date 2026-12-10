import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { replayMotion } from '@/lib/ui/replayMotion';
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

/** A short 8-char release or commit SHA that reveals the full hash on hover and copies it on click. */
export function ShortHash({ hash, className }: { hash: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  const copy = () => {
    void navigator.clipboard?.writeText(hash).then(() => {
      setCopied(true);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  };
  return <button type="button" className={`${styles.shortHash}${className ? ` ${className}` : ''}`} title={`${hash} — click to copy`} aria-label={copied ? 'Copied full hash' : `Copy full hash ${hash.slice(0, 8)}`} onClick={copy}>
    <code>{copied ? 'Copied' : hash.slice(0, 8)}</code>
  </button>;
}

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

/** A row action: an icon with its name shown on hover and on keyboard focus. `label` is the
 *  accessible name ("Edit Seasonal guide"); `tip` is the short word shown ("Edit"). A button
 *  at the end of its row sets `edge`, so its tip stays inside the row instead of widening the page. */
export function IconAction({ label, tip = label, icon, onClick, disabled = false, danger = false, edge = false }: {
  label: string; tip?: string; icon: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean; edge?: boolean;
}) {
  return <button type="button" className={`ghost btn-icon ${styles.iconAction}`} data-admin-tip data-danger={danger || undefined} data-edge={edge || undefined}
    data-tip={tip} aria-label={label} disabled={disabled} onClick={onClick}>{icon}</button>;
}

export const ADMIN_ICON = {
  edit: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.500 6.500 4 4" /></svg>,
  restore: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.600-5.900" /><path d="M4 4v5h5" /></svg>,
  remove: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 7h14" /><path d="M10 7V5h4v2" /><path d="M7 7l1 12h8l1-12" /><path d="M10 11v5M14 11v5" /></svg>,
  publish: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M5 20h14" /></svg>,
  up: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6" /></svg>,
  down: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 10 6 6 6-6" /></svg>,
  top: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 6h14" /><path d="m6 15 6-6 6 6" /></svg>,
  bottom: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 18h14" /><path d="m6 9 6 6 6-6" /></svg>,
  earlier: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>,
  later: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg>,
  refresh: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-14 5.300" /><path d="M4 12a8 8 0 0 1 14-5.300" /><path d="M18 3v4h-4" /><path d="M6 21v-4h4" /></svg>,
  duplicate: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="1.500" /><path d="M16 8V5.500A1.500 1.500 0 0 0 14.500 4h-9A1.500 1.500 0 0 0 4 5.500v9A1.500 1.500 0 0 0 5.500 16H8" /></svg>,
  history: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.600-5.900" /><path d="M4 4v5h5" /><path d="M12 8v4.500l3 1.800" /></svg>,
  grip: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.500" /><circle cx="15" cy="6" r="1.500" /><circle cx="9" cy="12" r="1.500" /><circle cx="15" cy="12" r="1.500" /><circle cx="9" cy="18" r="1.500" /><circle cx="15" cy="18" r="1.500" /></svg>,
} as const;

export interface TrackStep {
  label: string;
  /** A short line under the label: a date, a count, a reason. */
  note?: ReactNode;
  /** `done` is behind, `current` is where it stands, `waiting` is current but held, `failed`
   *  is where it stopped, `todo` is ahead. */
  state: 'done' | 'current' | 'waiting' | 'failed' | 'todo';
}

const TRACK_STATE: Record<TrackStep['state'], string> = { done: ', done', current: ', current step', waiting: ', on hold', failed: ', failed', todo: '' };
const TRACK_HERE: ReadonlySet<TrackStep['state']> = new Set(['current', 'waiting', 'failed']);

/** The steps something moves through, on one line, with where it stands marked.
 *
 *  `subject` names whose steps these are (a campaign's id, a page's path). When a step of
 *  the same subject is newly done, the line to the next step draws in green and the tick
 *  lands (styles/core/motion.css, data-admin-step-*); opening another subject replays
 *  nothing, since that is a different record, not progress. Required, so no call site can
 *  leave it out and have a switch between records read as an advance. */
export function StepTrack({ label, steps, subject }: { label: string; steps: readonly TrackStep[]; subject: string | number }) {
  const list = useRef<HTMLOListElement>(null);
  const seen = useRef<{ subject: string | number; states: readonly TrackStep['state'][] } | null>(null);
  const states = steps.map(step => step.state);
  const key = states.join(' ');
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { subject, states };
    if (before && before.subject !== subject && list.current) {
      // Another record: its marks take their colours without the crossfade. The new colours
      // are computed here, before paint, with transitions off, then transitions come back.
      const ol = list.current;
      ol.setAttribute('data-admin-step-snap', '');
      void ol.offsetWidth;
      requestAnimationFrame(() => ol.removeAttribute('data-admin-step-snap'));
    }
    if (!before || before.subject !== subject || before.states.length !== states.length) return;
    const items = list.current?.children;
    if (!items) return;
    states.forEach((state, index) => {
      if (state !== 'done' || before.states[index] === 'done') return;
      replayMotion(items[index], 'data-admin-step-land', { keyframes: 'admin-check-in' });
      replayMotion(items[index + 1], 'data-admin-step-draw', { keyframes: 'admin-step-draw' });
    });
    // `key` is the states joined: the effect runs when one changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, key]);
  return <ol ref={list} className={styles.track} aria-label={label} style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
    {steps.map((step, index) => <li key={step.label} data-state={step.state} aria-current={TRACK_HERE.has(step.state) ? 'step' : undefined}>
      <span className={styles.trackMark} data-admin-step-mark="" aria-hidden="true">{step.state === 'done'
        ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" data-admin-check=""><path d="m5 12.500 4.500 4.500L19 7.500" /></svg>
        : step.state === 'failed' ? '!' : index + 1}</span>
      <span className={styles.trackLabel}>{step.label}<span className="visually-hidden">{TRACK_STATE[step.state]}</span></span>
      {step.note && <span className={styles.trackNote}>{step.note}</span>}
    </li>)}
  </ol>;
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
  /** A bar inside a card in a list of editors: it stays in its card and does not stick. */
  inline?: boolean;
  /** The words for a view that saves settings and publishes nothing. */
  savedLabel?: string;
  dirtyLabel?: string;
  idleLabel?: string;
  /** Stands in for the publishing button when the next step is not a save ("Unhide poll"). */
  action?: ReactNode;
}

/**
 * The bar every editor ends in: what is unpublished, Discard, and the one publishing
 * button, always in the same place at the bottom of the view. It stays in the layout
 * (never fixed over content), sticking to the bottom edge while the form is taller than
 * the window.
 */
export function SaveBar({ dirty, saving, saved = false, subject, impact, saveLabel, savingLabel = 'Publishing…', onDiscard, discardLabel = 'Discard edits', form, disabled = false,
  inline = false, savedLabel = 'Published', dirtyLabel = 'Unpublished edits', idleLabel = 'No unpublished edits', action }: SaveBarProps) {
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
  return <div className={styles.saveBar} data-admin-save-bar data-inline={inline || undefined} data-admin-wash={(wash && state === 'saved') || undefined} data-state={state}
    onAnimationEnd={event => { if (event.animationName === 'admin-saved-wash') setWash(false); }}>
    <div className={styles.saveBarText}>
      {state === 'saved' ? <>
        <svg className={styles.saveBarCheck} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path data-admin-check d="m5 12.500 4.500 4.500L19 7.500" /></svg>
        <span><strong>{savedLabel}</strong> · {subject}</span>
      </> : state === 'clean' ? <span className={styles.saveBarIdle}>{idleLabel} · {subject}</span> : <>
        <span className={`${styles.dot} ${styles.saveBarDot}`} data-admin-dot aria-hidden="true" />
        <span><strong>{saving ? savingLabel : dirtyLabel}</strong> · {subject}</span>
      </>}
    </div>
    <div className={styles.saveBarActions}>
      {impact && state !== 'saved' && <ImpactBadge impact={impact} />}
      <button type="button" className="ghost btn-sm" disabled={!dirty || saving} onClick={onDiscard}>{discardLabel}</button>
      {action ?? <button type="submit" form={form} className="primary btn-sm" disabled={!dirty || saving || disabled}>{saving ? savingLabel : saveLabel}</button>}
    </div>
  </div>;
}
