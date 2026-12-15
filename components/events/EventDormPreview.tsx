import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from '@/components/content/ContentImage';
import { useContentUrl } from '@/lib/content/context';
import { fetchAsset } from '@/lib/assets/assetRetry';
import dormScenesConfig from '@/config/dorm-scenes.json';
import type { FurniturePiece } from '@/lib/events/tableRewards';
import type { DormOperatorChibi } from '@/lib/events/dormTypes';
export type { DormOperatorChibi } from '@/lib/events/dormTypes';
import {
  chibiActivities,
  chibiIdleAnimation,
  chooseChibiTap,
  type ChibiActivity,
  type ChibiAnimation,
} from '@/lib/operators/chibiRoutine';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';
import type { DormSceneData } from './Dorm3DStage';
import DormPreviewBox from './DormPreviewBox';

const ChibiCanvas = dynamic(() => import('@/components/operators/ChibiCanvas'), { ssr: false });
const Dorm3DStage = dynamic(() => import('./Dorm3DStage'), { ssr: false, loading: () => <DormPreviewBox /> });
const DORM_THEMES = new Set<string>(dormScenesConfig.themes);

type HotspotAction = 'sit' | 'sleep' | 'inspect';

interface DormHotspot {
  id: string;
  name: string;
  action: HotspotAction;
  x: number;
  y: number;
}

interface ChibiActorState {
  name: string;
  x: number;
  y: number;
  flipped: boolean;
  moving: boolean;
  activity: ChibiActivity;
  clip: string;
  animationSequence: number;
  moveDurationMs: number;
  reaction: 'heart' | 'sparkle' | null;
  hotspotId: string | null;
}

const SLEEP_RE = /\b(bed|cot|hammock|bunk|mattress|futon|lounger|daybed|crib|sleeping)\b|床|榻|吊床|睡/i;
const SIT_RE = /\b(chair|sofa|couch|bench|stool|seat|armchair|ottoman|settee|pew|throne|beanbag|recliner|cushion)\b|沙发|椅|凳|座|蒲团/i;

const HOTSPOT_SLOTS: readonly [number, number][] = [
  [22, 68],
  [50, 62],
  [78, 68],
  [34, 78],
  [66, 78],
  [50, 82],
];

const INITIAL_CHIBI_SLOTS: readonly [number, number][] = [
  [28, 76],
  [52, 74],
  [72, 76],
  [40, 82],
  [62, 82],
];

const MAX_DORM_CHIBIS = 5;
const NOOP = () => {};

function HotspotIcon({ action }: { action: HotspotAction }) {
  if (action === 'sit') {
    return (
      <svg className="event-dorm-hotspot-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 11V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4" />
        <path d="M3 11h18v5H3z" />
        <path d="M5 16v4M19 16v4" />
      </svg>
    );
  }
  if (action === 'sleep') {
    return (
      <svg className="event-dorm-hotspot-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    );
  }
  return (
    <svg className="event-dorm-hotspot-icon" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l2.3 6.7L21 11l-6.7 2.3L12 20l-2.3-6.7L3 11l6.7-2.3L12 2z" />
    </svg>
  );
}

function ReactionIcon({ kind }: { kind: 'heart' | 'sparkle' }) {
  if (kind === 'heart') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6L12 2z" />
    </svg>
  );
}

export function classifyFurnitureHotspot(piece: Pick<FurniturePiece, 'name'>): HotspotAction {
  if (SLEEP_RE.test(piece.name)) return 'sleep';
  if (SIT_RE.test(piece.name)) return 'sit';
  return 'inspect';
}

export function buildDormHotspots(pieces: readonly FurniturePiece[]): DormHotspot[] {
  const sleep: FurniturePiece[] = [];
  const sit: FurniturePiece[] = [];
  const inspect: FurniturePiece[] = [];
  for (const piece of pieces) {
    const kind = classifyFurnitureHotspot(piece);
    if (kind === 'sleep') sleep.push(piece);
    else if (kind === 'sit') sit.push(piece);
    else inspect.push(piece);
  }
  const picked: FurniturePiece[] = [
    ...sit.slice(0, 2),
    ...sleep.slice(0, 2),
    ...inspect.slice(0, 4),
  ].slice(0, HOTSPOT_SLOTS.length);
  return picked.map((piece, idx) => {
    const [x, y] = HOTSPOT_SLOTS[idx];
    return { id: piece.id, name: piece.name, action: classifyFurnitureHotspot(piece), x, y };
  });
}

/** A furniture spot's action, as its message names it. */
const ACTION_KEY = { sit: 'dorm.sit', sleep: 'dorm.sleep', inspect: 'dorm.admire' } as const;

function initialActors(chibis: readonly DormOperatorChibi[]): ChibiActorState[] {
  return chibis.slice(0, MAX_DORM_CHIBIS).map((op, i) => {
    const [x, y] = INITIAL_CHIBI_SLOTS[i % INITIAL_CHIBI_SLOTS.length];
    return {
      name: op.name,
      x,
      y,
      flipped: i % 2 === 1,
      moving: false,
      activity: 'idle',
      clip: 'Relax',
      animationSequence: 0,
      moveDurationMs: 0,
      reaction: null,
      hotspotId: null,
    };
  });
}

function pickClipForAction(animations: readonly ChibiAnimation[], action: HotspotAction): { clip: string; activity: ChibiActivity } {
  const acts = chibiActivities(animations);
  if (action === 'sit' && acts.sit.length > 0) {
    return { clip: acts.sit[0].name, activity: 'sit' };
  }
  if (action === 'sleep' && acts.sleep.length > 0) {
    return { clip: acts.sleep[0].name, activity: 'sleep' };
  }
  const idle = chibiIdleAnimation(animations) ?? 'Relax';
  return { clip: idle, activity: 'idle' };
}

export default function EventDormPreview({
  title,
  themeId,
  imagePath,
  pieces,
  chibis,
}: {
  title: string;
  themeId?: string | null;
  imagePath?: string | null;
  pieces: FurniturePiece[];
  chibis: DormOperatorChibi[];
}) {
  const text = useSiteText(EVENT_TEXT);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentUrl = useContentUrl();
  const [inView, setInView] = useState(false);
  const [scene3d, setScene3d] = useState<DormSceneData | null>(null);
  // Once this browser could not draw the 3D room, keep the flat preview: loading the
  // scene again would swap the room in and out under the reader.
  const [scene3dUnavailable, setScene3dUnavailable] = useState(false);
  const [showChibis, setShowChibis] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeNote, setActiveNote] = useState<string | null>(null);
  const [failedChibis, setFailedChibis] = useState<Record<string, boolean>>({});

  // When a 3D dorm scene has been extracted for this themeId, load it from R2 once scrolled near.
  useEffect(() => {
    setScene3d(null);
    if (!themeId || !inView || scene3dUnavailable || !DORM_THEMES.has(themeId)) return;
    const abort = new AbortController();
    const url = contentUrl(`${dormScenesConfig.baseUrl}dorm-scenes/${encodeURIComponent(themeId)}/scene.json`);
    fetchAsset(url, { signal: abort.signal })
      .then((res) => (res.ok ? (res.json() as Promise<DormSceneData>) : null))
      .then((data) => {
        if (data && Array.isArray(data.roomDraws) && Array.isArray(data.placements) && !abort.signal.aborted) {
          setScene3d(data);
        }
      })
      .catch(() => { /* Fall back cleanly to shop-art preview when no 3D scene exists. */ });
    return () => abort.abort();
  }, [themeId, inView, scene3dUnavailable, contentUrl]);

  const visibleChibis = useMemo(() => chibis.slice(0, MAX_DORM_CHIBIS), [chibis]);
  const hotspots = useMemo(() => buildDormHotspots(pieces), [pieces]);
  const [actors, setActors] = useState<ChibiActorState[]>(() => initialActors(visibleChibis));
  const animationsRef = useRef<Record<string, ChibiAnimation[]>>({});
  const timersRef = useRef<Record<string, number>>({});

  const markChibiFailed = useCallback((name: string) => {
    setFailedChibis((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
  }, []);
  const handleSceneUnavailable = useCallback(() => {
    setScene3dUnavailable(true);
    setScene3d(null);
  }, []);

  useEffect(() => {
    setActors(initialActors(visibleChibis));
  }, [visibleChibis]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Lazy-mount WebGL chibis only when scrolled near the dorm section.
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
      { rootMargin: '240px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  const clearActorTimer = useCallback((name: string) => {
    const id = timersRef.current[name];
    if (id !== undefined) {
      window.clearTimeout(id);
      delete timersRef.current[name];
    }
  }, []);

  useEffect(() => () => {
    for (const id of Object.values(timersRef.current)) window.clearTimeout(id);
    timersRef.current = {};
  }, []);

  const walkActorTo = useCallback((name: string, targetX: number, targetY: number, hotspot?: DormHotspot) => {
    clearActorTimer(name);
    setActors((prev) => prev.map((actor) => {
      if (actor.name !== name) return actor;
      const dist = Math.hypot(targetX - actor.x, targetY - actor.y);
      const durationMs = reducedMotion ? 0 : Math.max(450, Math.min(2600, Math.round(dist * 34)));
      const flipped = targetX < actor.x ? true : targetX > actor.x ? false : actor.flipped;

      timersRef.current[name] = window.setTimeout(() => {
        const anims = animationsRef.current[name] ?? [];
        setActors((current) => current.map((a) => {
          if (a.name !== name) return a;
          if (hotspot) {
            const chosen = pickClipForAction(anims, hotspot.action);
            return {
              ...a,
              moving: false,
              activity: chosen.activity,
              clip: chosen.clip,
              animationSequence: a.animationSequence + 1,
              reaction: hotspot.action === 'inspect' ? 'sparkle' : null,
              hotspotId: hotspot.id,
            };
          }
          const idle = chibiIdleAnimation(anims) ?? 'Relax';
          return {
            ...a,
            moving: false,
            activity: 'idle',
            clip: idle,
            animationSequence: a.animationSequence + 1,
            reaction: null,
            hotspotId: null,
          };
        }));
        if (hotspot?.action === 'inspect') {
          timersRef.current[name] = window.setTimeout(() => {
            setActors((current) => current.map((a) => (a.name === name ? { ...a, reaction: null } : a)));
          }, 1600);
        }
      }, durationMs);

      return {
        ...actor,
        x: targetX,
        y: targetY,
        flipped,
        moving: !reducedMotion && durationMs > 0,
        activity: !reducedMotion && durationMs > 0 ? 'walking' : actor.activity,
        moveDurationMs: durationMs,
        reaction: null,
        hotspotId: hotspot?.id ?? null,
      };
    }));
  }, [clearActorTimer, reducedMotion]);

  // Autonomous roaming & furniture interaction loop.
  useEffect(() => {
    if (!inView || !showChibis || reducedMotion || visibleChibis.length === 0) return;
    const interval = window.setInterval(() => {
      setActors((current) => {
        const available = current.filter((a) => !a.moving && a.activity !== 'tap' && a.activity !== 'trust-tap');
        if (available.length === 0) return current;
        const chosen = available[Math.floor(Math.random() * available.length)];
        const occupiedHotspots = new Set(current.map((a) => a.hotspotId).filter(Boolean));
        const freeHotspots = hotspots.filter((h) => !occupiedHotspots.has(h.id));
        if (freeHotspots.length > 0 && Math.random() < 0.45) {
          const spot = freeHotspots[Math.floor(Math.random() * freeHotspots.length)];
          window.setTimeout(() => walkActorTo(chosen.name, spot.x, spot.y, spot), 0);
        } else {
          const nextX = 14 + Math.random() * 72;
          const nextY = 58 + Math.random() * 26;
          window.setTimeout(() => walkActorTo(chosen.name, nextX, nextY), 0);
        }
        return current;
      });
    }, 4200);
    return () => window.clearInterval(interval);
  }, [inView, showChibis, reducedMotion, visibleChibis.length, hotspots, walkActorTo]);

  const handleChibiTap = useCallback((name: string) => {
    clearActorTimer(name);
    const anims = animationsRef.current[name] ?? [];
    // 50/50 split between normal tap (Interact) and trust tap (Special), falling back cleanly if only one exists.
    const tap = chooseChibiTap(anims, false, Math.random, true);
    const isTrust = tap ? tap.activity === 'trust-tap' : Math.random() < 0.5;
    const reaction: 'heart' | 'sparkle' = isTrust ? 'heart' : 'sparkle';
    setActiveNote(text(isTrust ? 'dorm.trustTap' : 'dorm.tap', { operator: name }));
    setActors((prev) => prev.map((actor) => {
      if (actor.name !== name) return actor;
      return {
        ...actor,
        moving: false,
        activity: tap?.activity ?? (isTrust ? 'trust-tap' : 'tap'),
        clip: tap?.clip ?? actor.clip,
        animationSequence: actor.animationSequence + 1,
        reaction,
      };
    }));
    const holdMs = Math.max(1200, Math.min(3600, tap?.duration ?? 1500));
    timersRef.current[name] = window.setTimeout(() => {
      const idle = chibiIdleAnimation(animationsRef.current[name] ?? []) ?? 'Relax';
      setActors((prev) => prev.map((actor) => (
        actor.name === name
          ? { ...actor, activity: 'idle', clip: idle, animationSequence: actor.animationSequence + 1, reaction: null }
          : actor
      )));
    }, holdMs);
  }, [clearActorTimer, text]);

  const handleHotspotClick = useCallback((spot: DormHotspot) => {
    if (!showChibis || actors.length === 0) return;
    const candidates = actors.filter((a) => !a.moving && a.hotspotId !== spot.id);
    const pool = candidates.length > 0 ? candidates : actors;
    const nearest = [...pool].sort((a, b) => Math.hypot(a.x - spot.x, a.y - spot.y) - Math.hypot(b.x - spot.x, b.y - spot.y))[0];
    if (!nearest) return;
    setActiveNote(text('dorm.walk', { operator: nearest.name, spot: spot.name, action: text(ACTION_KEY[spot.action]) }));
    walkActorTo(nearest.name, spot.x, spot.y, spot);
  }, [actors, showChibis, text, walkActorTo]);

  const handleReset = useCallback(() => {
    for (const id of Object.values(timersRef.current)) window.clearTimeout(id);
    timersRef.current = {};
    setActiveNote(null);
    setActors(initialActors(visibleChibis));
  }, [visibleChibis]);

  const registerAnimations = useCallback((name: string, values: string[], durations?: Record<string, number>) => {
    animationsRef.current[name] = values.map((animName) => ({
      name: animName,
      duration: durations?.[animName] ?? 1,
    }));
  }, []);

  if (scene3d && themeId) {
    return (
      <div ref={containerRef}>
        <Dorm3DStage themeId={themeId} scene={scene3d} title={title} chibis={visibleChibis} onUnavailable={handleSceneUnavailable} />
      </div>
    );
  }

  if (!imagePath && !themeId && visibleChibis.length === 0) return null;

  return (
    <div ref={containerRef} className="event-dorm-preview">
      <div className="event-dorm-toolbar">
        <span className="hint event-dorm-status" aria-live="polite">
          {activeNote ?? (visibleChibis.length > 0
            ? text('dorm.hint')
            : text('dorm.preview'))}
        </span>
        {visibleChibis.length > 0 && (
          <div className="event-dorm-controls">
            <button
              type="button"
              className="ghost btn-sm"
              aria-pressed={showChibis}
              onClick={() => setShowChibis((v) => !v)}
            >
              {/* Both words, one hidden: the button keeps the wider one's width when pressed. */}
              <span className="event-dorm-toggle">
                <span className={showChibis ? 'is-off' : undefined}>{text('dorm.show')}</span>
                <span className={showChibis ? undefined : 'is-off'}>{text('dorm.hide')}</span>
              </span>
            </button>
            <button type="button" className="ghost btn-sm" disabled={!showChibis} onClick={handleReset}>
              {text('dorm.reset')}
            </button>
          </div>
        )}
      </div>

      <div className="event-dorm-stage" role="region" aria-label={text('dorm.room', { title })}>
        {imagePath ? (
          <Image
            className="event-dorm-backdrop"
            src={imagePath}
            alt={text('dorm.shopArt', { title })}
            fill
            sizes="(max-width: 720px) 100vw, 960px"
            style={{ objectFit: 'cover' }}
          />
        ) : (
          <div className="event-dorm-backdrop-fallback" aria-hidden="true" />
        )}

        <div className="event-dorm-floor-tint" aria-hidden="true" />

        {showChibis && visibleChibis.length > 0 && hotspots.map((spot) => {
          const isActive = actors.some((a) => a.hotspotId === spot.id && !a.moving);
          return (
            <button
              key={spot.id}
              type="button"
              className={`btn-bare event-dorm-hotspot event-dorm-hotspot-${spot.action}${isActive ? ' is-active' : ''}`}
              style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
              onClick={() => handleHotspotClick(spot)}
              aria-label={text('dorm.spotLabel', { spot: spot.name, action: text(ACTION_KEY[spot.action]) })}
              title={text('dorm.spot', { spot: spot.name, action: text(ACTION_KEY[spot.action]) })}
            >
              <HotspotIcon action={spot.action} />
              <span className="event-dorm-hotspot-label">{text(ACTION_KEY[spot.action])}</span>
            </button>
          );
        })}

        {inView && showChibis && visibleChibis.map((op) => {
          const actor = actors.find((a) => a.name === op.name);
          if (!actor) return null;
          const failed = !!failedChibis[op.name];
          return (
            <div
              key={op.name}
              className={`event-dorm-chibi${actor.moving ? ' is-moving' : ''}`}
              style={{
                left: `${actor.x}%`,
                top: `${actor.y}%`,
                zIndex: Math.round(actor.y),
              }}
            >
              {actor.reaction && (
                <span
                  key={`${op.name}-${actor.animationSequence}`}
                  className={`event-dorm-reaction event-dorm-reaction-${actor.reaction}`}
                  aria-hidden="true"
                >
                  <ReactionIcon kind={actor.reaction} />
                </span>
              )}
              {failed ? (
                <button
                  type="button"
                  className="btn-bare event-dorm-chibi-fallback"
                  onClick={() => handleChibiTap(op.name)}
                  aria-label={text('dorm.chibi', { operator: op.name })}
                >
                  <Image src={op.iconPath} alt="" width={54} height={54} className={`tier-${op.rarity}`} />
                </button>
              ) : (
                <div className="event-dorm-chibi-canvas">
                  <ChibiCanvas
                    model={op.model}
                    label={op.name}
                    animation={actor.clip}
                    onAnimationChange={NOOP}
                    onAnimationsChange={(values, durations) => registerAnimations(op.name, values, durations)}
                    onLoadError={() => markChibiFailed(op.name)}
                    paused={false}
                    moving={actor.moving}
                    flipped={actor.flipped}
                    onPointerDown={NOOP}
                    onTap={() => handleChibiTap(op.name)}
                    roaming={true}
                    activity={actor.activity}
                    animationSequence={actor.animationSequence}
                    playWhilePaused={true}
                  />
                </div>
              )}
              <span className="event-dorm-chibi-name">{op.name}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
