import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from '@/components/content/ContentImage';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import type { DormOperatorChibi } from '@/lib/events/dormTypes';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';
import {
  chibiActivities,
  chibiIdleAnimation,
  chooseChibiTap,
  type ChibiActivity,
  type ChibiAnimation,
} from '@/lib/operators/chibiRoutine';

const ChibiCanvas = dynamic(() => import('@/components/operators/ChibiCanvas'), { ssr: false });

interface LoungeActor {
  name: string;
  flipped: boolean;
  moving: boolean;
  activity: ChibiActivity;
  clip: string;
  animationSequence: number;
  reaction: 'heart' | 'sparkle' | null;
}

const MAX_LOUNGE_CHIBIS = 10;
const NOOP = () => {};

function ReactionIcon({ kind }: { kind: 'heart' | 'sparkle' }) {
  if (kind === 'heart') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6L12 2z" />
    </svg>
  );
}

/** Sleek Rhodes Island dorm chair/stool prop spawned underneath a sitting chibi. */
function ChairProp() {
  return (
    <svg className="event-banner-chibi-prop is-chair" width="58" height="40" viewBox="0 0 58 40" fill="none" aria-hidden="true">
      <ellipse cx="29" cy="36" rx="22" ry="3.5" fill="rgba(0,0,0,0.38)" />
      <rect x="13" y="21" width="32" height="6" rx="2" fill="var(--panel)" stroke="var(--line)" strokeWidth="1.4" />
      <rect x="15" y="18" width="28" height="4" rx="1.5" fill="color-mix(in srgb, var(--teal) 28%, var(--panel-2))" stroke="color-mix(in srgb, var(--teal) 55%, var(--line))" strokeWidth="1.2" />
      <path d="M18 27v8M40 27v8M20 31h18" stroke="var(--text-dim)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** Sleek Rhodes Island dorm cot/bed prop spawned underneath a sleeping chibi. */
function BedProp() {
  return (
    <svg className="event-banner-chibi-prop is-bed" width="98" height="42" viewBox="0 0 98 42" fill="none" aria-hidden="true">
      <ellipse cx="49" cy="38" rx="44" ry="3.5" fill="rgba(0,0,0,0.4)" />
      <rect x="10" y="12" width="5" height="24" rx="1.5" fill="var(--text-dim)" />
      <rect x="83" y="18" width="5" height="18" rx="1.5" fill="var(--text-dim)" />
      <rect x="13" y="22" width="72" height="9" rx="2" fill="var(--panel)" stroke="var(--line)" strokeWidth="1.4" />
      <rect x="15" y="18" width="16" height="5" rx="2" fill="color-mix(in srgb, var(--text) 18%, var(--panel-2))" stroke="var(--line)" strokeWidth="1.1" />
      <rect x="31" y="19" width="52" height="5" rx="1.5" fill="color-mix(in srgb, var(--teal) 26%, var(--panel-2))" stroke="color-mix(in srgb, var(--teal) 50%, var(--line))" strokeWidth="1.1" />
    </svg>
  );
}

function initialLoungeActors(chibis: readonly DormOperatorChibi[]): LoungeActor[] {
  const count = Math.min(chibis.length, MAX_LOUNGE_CHIBIS);
  return chibis.slice(0, count).map((op, i) => ({
    name: op.name,
    flipped: i % 2 === 1,
    moving: false,
    activity: 'idle',
    clip: 'Relax',
    animationSequence: 0,
    reaction: null,
  }));
}

type CycleChoice =
  | { kind: 'idle'; clip: string }
  | { kind: 'walk' }
  | { kind: 'sit'; clip: string }
  | { kind: 'sleep'; clip: string }
  | { kind: 'tap'; clip: string; durationMs: number; trust: boolean };

function pickRandomAnimation(anims: readonly ChibiAnimation[], currentActivity: ChibiActivity): CycleChoice {
  const acts = chibiActivities(anims);
  const idleClip = chibiIdleAnimation(anims) ?? 'Relax';
  const hasWalk = anims.some((a) => a.duration > 0 && /^(move|walk)$/i.test(a.name));
  const choices: CycleChoice[] = [{ kind: 'idle', clip: idleClip }];

  if (hasWalk) choices.push({ kind: 'walk' });
  if (acts.sit.length > 0) choices.push({ kind: 'sit', clip: acts.sit[Math.floor(Math.random() * acts.sit.length)].name });
  if (acts.sleep.length > 0) choices.push({ kind: 'sleep', clip: acts.sleep[Math.floor(Math.random() * acts.sleep.length)].name });

  const interact = anims.find((a) => a.duration > 0 && /^interact(?:[_\d].*)?$/i.test(a.name));
  const special = anims.find((a) => a.duration > 0 && /^special(?:[_\d].*)?$/i.test(a.name));
  if (interact) choices.push({ kind: 'tap', clip: interact.name, durationMs: interact.duration * 1000, trust: false });
  if (special) choices.push({ kind: 'tap', clip: special.name, durationMs: special.duration * 1000, trust: true });

  // Prefer switching to a different activity when multiple options exist.
  const varied = choices.filter((c) => {
    if (c.kind === 'walk') return currentActivity !== 'walking';
    if (c.kind === 'idle') return currentActivity !== 'idle';
    if (c.kind === 'sit') return currentActivity !== 'sit';
    if (c.kind === 'sleep') return currentActivity !== 'sleep';
    return true;
  });
  const pool = varied.length > 0 ? varied : choices;
  return pool[Math.floor(Math.random() * pool.length)];
}

export default function EventBannerChibiLounge({
  chibis,
  className = '',
  layout = 'lounge',
  onStatusChange,
}: {
  chibis: DormOperatorChibi[];
  className?: string;
  layout?: 'lounge' | 'compact' | 'paired';
  onStatusChange?: (hint: string | null) => void;
}) {
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(EVENT_TEXT);
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [failedChibis, setFailedChibis] = useState<Record<string, boolean>>({});

  const visibleChibis = useMemo(() => chibis.slice(0, MAX_LOUNGE_CHIBIS), [chibis]);
  const [actors, setActors] = useState<LoungeActor[]>(() => initialLoungeActors(visibleChibis));
  const actorsRef = useRef<LoungeActor[]>(actors);
  actorsRef.current = actors;

  const animationsRef = useRef<Record<string, ChibiAnimation[]>>({});
  const revertTimersRef = useRef<Record<string, number>>({});
  const cycleTimersRef = useRef<Record<string, number>>({});
  const hintTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setActors(initialLoungeActors(visibleChibis));
  }, [visibleChibis]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  const clearRevertTimer = useCallback((name: string) => {
    const id = revertTimersRef.current[name];
    if (id !== undefined) {
      window.clearTimeout(id);
      delete revertTimersRef.current[name];
    }
  }, []);

  useEffect(() => () => {
    for (const id of Object.values(revertTimersRef.current)) window.clearTimeout(id);
    for (const id of Object.values(cycleTimersRef.current)) window.clearTimeout(id);
    revertTimersRef.current = {};
    cycleTimersRef.current = {};
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
  }, []);

  const markFailed = useCallback((name: string) => {
    setFailedChibis((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
  }, []);

  const registerAnimations = useCallback((name: string, values: string[], durations?: Record<string, number>) => {
    animationsRef.current[name] = values.map((animName) => ({
      name: animName,
      duration: durations?.[animName] ?? 1,
    }));
  }, []);

  // Staggered per-chibi random animation cycle (3.5-5.5s), paused under reduced motion.
  useEffect(() => {
    if (!inView || reducedMotion || visibleChibis.length === 0) return;
    let cancelled = false;

    const scheduleNext = (name: string, initialDelayMs?: number) => {
      const delay = initialDelayMs ?? (3500 + Math.random() * 2000);
      cycleTimersRef.current[name] = window.setTimeout(() => {
        if (cancelled) return;
        const current = actorsRef.current.find((a) => a.name === name);
        const anims = animationsRef.current[name] ?? [];
        if (current && anims.length > 0 && current.activity !== 'tap' && current.activity !== 'trust-tap') {
          const choice = pickRandomAnimation(anims, current.activity);
          clearRevertTimer(name);
          if (choice.kind === 'tap') {
            setActors((prev) => prev.map((a) => (
              a.name === name
                ? {
                  ...a,
                  moving: false,
                  activity: choice.trust ? 'trust-tap' : 'tap',
                  clip: choice.clip,
                  animationSequence: a.animationSequence + 1,
                  reaction: choice.trust ? 'heart' : 'sparkle',
                }
                : a
            )));
            const holdMs = Math.max(1200, Math.min(3400, choice.durationMs || 1500));
            revertTimersRef.current[name] = window.setTimeout(() => {
              const idle = chibiIdleAnimation(animationsRef.current[name] ?? []) ?? 'Relax';
              setActors((prev) => prev.map((a) => (
                a.name === name
                  ? { ...a, moving: false, activity: 'idle', clip: idle, animationSequence: a.animationSequence + 1, reaction: null }
                  : a
              )));
            }, holdMs);
          } else if (choice.kind === 'walk') {
            setActors((prev) => prev.map((a) => (
              a.name === name
                ? { ...a, moving: true, flipped: Math.random() < 0.5 ? !a.flipped : a.flipped, activity: 'walking', reaction: null }
                : a
            )));
          } else {
            const nextAct: ChibiActivity = choice.kind === 'sit' ? 'sit' : choice.kind === 'sleep' ? 'sleep' : 'idle';
            setActors((prev) => prev.map((a) => (
              a.name === name
                ? { ...a, moving: false, activity: nextAct, clip: choice.clip, animationSequence: a.animationSequence + 1, reaction: null }
                : a
            )));
          }
        }
        scheduleNext(name);
      }, delay);
    };

    visibleChibis.forEach((op, idx) => {
      scheduleNext(op.name, 1800 + idx * 950 + Math.random() * 900);
    });

    return () => {
      cancelled = true;
      for (const id of Object.values(cycleTimersRef.current)) window.clearTimeout(id);
      cycleTimersRef.current = {};
    };
  }, [inView, reducedMotion, visibleChibis, clearRevertTimer]);

  const handleTap = useCallback((name: string) => {
    clearRevertTimer(name);
    const anims = animationsRef.current[name] ?? [];
    const tap = chooseChibiTap(anims, false, Math.random, true);
    const isTrust = tap ? tap.activity === 'trust-tap' : Math.random() < 0.5;
    const nextHint = text(isTrust ? 'dorm.trustTap' : 'dorm.tap', { operator: officialNames.operatorName(name) });
    setStatusHint(nextHint);
    onStatusChange?.(nextHint);
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => {
      setStatusHint(null);
      onStatusChange?.(null);
    }, 2400);

    setActors((prev) => prev.map((a) => (
      a.name === name
        ? {
          ...a,
          moving: false,
          activity: tap?.activity ?? (isTrust ? 'trust-tap' : 'tap'),
          clip: tap?.clip ?? a.clip,
          animationSequence: a.animationSequence + 1,
          reaction: isTrust ? 'heart' : 'sparkle',
        }
        : a
    )));

    const holdMs = Math.max(1200, Math.min(3400, tap?.duration ?? 1500));
    revertTimersRef.current[name] = window.setTimeout(() => {
      const idle = chibiIdleAnimation(animationsRef.current[name] ?? []) ?? 'Relax';
      setActors((prev) => prev.map((a) => (
        a.name === name
          ? { ...a, moving: false, activity: 'idle', clip: idle, animationSequence: a.animationSequence + 1, reaction: null }
          : a
      )));
    }, holdMs);
  }, [clearRevertTimer, officialNames, onStatusChange, text]);

  if (visibleChibis.length === 0) return null;

  const stage = (
    <div
      className={`event-banner-chibi-stage${layout === 'lounge' ? '' : ' is-compact'}`}
      data-many={visibleChibis.length > 3 ? 'true' : undefined}
      role="region"
      aria-label={text('chibis.region')}
    >
      <div className="event-banner-chibi-horizon" aria-hidden="true" />
      {visibleChibis.map((op) => {
        const actor = actors.find((a) => a.name === op.name);
        if (!actor) return null;
        const failed = !!failedChibis[op.name];
        return (
          <div key={op.name} className="event-banner-chibi-slot">
            <div className="event-banner-chibi-actor">
              {actor.reaction && (
                <span
                  key={`${op.name}-${actor.animationSequence}`}
                  className={`event-dorm-reaction event-dorm-reaction-${actor.reaction}`}
                  aria-hidden="true"
                >
                  <ReactionIcon kind={actor.reaction} />
                </span>
              )}
              {actor.activity === 'sleep' && (
                <span className="event-banner-chibi-zzz" aria-hidden="true">z</span>
              )}
              {actor.activity === 'sit' && <ChairProp />}
              {actor.activity === 'sleep' && <BedProp />}
              {inView && (failed ? (
                <button
                  type="button"
                  className="btn-bare event-dorm-chibi-fallback"
                  onClick={() => handleTap(op.name)}
                  aria-label={text('chibis.label', { operator: officialNames.operatorName(op.name) })}
                >
                  <Image src={op.iconPath} alt="" width={52} height={52} className={`tier-${op.rarity}`} />
                </button>
              ) : (
                <div className="event-banner-chibi-canvas">
                  <ChibiCanvas
                    model={op.model}
                    label={officialNames.operatorName(op.name)}
                    animation={actor.clip}
                    onAnimationChange={NOOP}
                    onAnimationsChange={(values, durations) => registerAnimations(op.name, values, durations)}
                    onLoadError={() => markFailed(op.name)}
                    paused={false}
                    moving={actor.moving}
                    flipped={actor.flipped}
                    onPointerDown={NOOP}
                    onTap={() => handleTap(op.name)}
                    roaming={true}
                    activity={actor.activity}
                    animationSequence={actor.animationSequence}
                    playWhilePaused={true}
                  />
                </div>
              ))}
            </div>
            {layout === 'paired' ? (
              <span className="event-banner-chibi-label" aria-live="polite">{statusHint ?? text('chibis.tap')}</span>
            ) : <span className="event-banner-chibi-label" lang={officialNames.operator(op.name) ? officialNames.lang : undefined}>{officialNames.operatorName(op.name)}</span>}
          </div>
        );
      })}
    </div>
  );

  if (layout !== 'lounge') {
    return (
      <div ref={containerRef} className={`event-banner-chibis-inline ${className}`.trim()}>
        {stage}
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`event-detail-lineup event-banner-chibis ${className}`.trim()}>
      <h4>
        {text('chibis.title')}
        <span className="event-banner-chibis-hint" aria-live="polite">
          {statusHint ?? text('chibis.tap')}
        </span>
      </h4>
      {stage}
    </div>
  );
}
