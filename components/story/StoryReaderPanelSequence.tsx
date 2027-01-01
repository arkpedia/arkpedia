import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { StoryLine } from '@/lib/story/nativeStory';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { sampleStoryKeyArt } from '@/lib/story/storyKeyArt';
import { storyMotion } from '@/lib/story/storyMotion';
import type { loadStorySequences, StoryTimeline } from '@/lib/story/storyPanelTimeline';
import type { StoryPanel } from '@/lib/story/storyPicture';
import { STORY_TEXT } from './strings';

export function privateStoryIllustrations() {
  return process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_STORY_MEDIA === '1' &&
    typeof window !== 'undefined' && /^(?:127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
}

export function useLocalSequence(lines:StoryLine[], index:number) {
  const [replay, setReplay] = useState({ line:-1, key:0 });
  const reduced = useReducedMotion();
  useClientLayoutEffect(() => {
    if (replay.line !== -1 && (reduced || index !== replay.line)) setReplay(state => ({ ...state, line:-1 }));
  }, [index, replay.line, reduced]);
  const [current, select] = useState<Awaited<ReturnType<typeof loadStorySequences>>>();
  useEffect(() => () => current?.close(), [current]);
  const [local, setLocal] = useState(new Map<StoryTimeline['art'],StoryTimeline>());
  const names = useMemo(() => {
    const local = privateStoryIllustrations();
    if (!local && !storyMotion) return '';
    const ids = new Set<StoryTimeline['art']>();
    for (const line of lines) {
      for (const cue of [...(line.cues ?? []), ...(line.endCues ?? [])]) {
        if (cue.kind === 'panel' && cue.animeKv && (local || storyMotion?.illustration(cue.animeKv))) ids.add(cue.animeKv);
      }
    }
    return [...ids].join(',');
  }, [lines]);
  useEffect(() => {
    if (!names) return;
    const controller = new AbortController();
    const loaded = new Map<StoryTimeline['art'],StoryTimeline>();
    void import('@/lib/story/storyPanelTimeline').then(async module => {
      for (const art of names.split(',') as StoryTimeline['art'][]) {
        if (controller.signal.aborted) return;
        try {
          const player = await module.fetchStorySequence(art, controller.signal);
          if (controller.signal.aborted) { player.close(); return; }
          loaded.set(art, player);
          setLocal(new Map(loaded));
        } catch { /* A missing scene keeps its still. Continue any later scene. */ }
      }
    }).catch(() => { /* A failed chunk also leaves the still visible. */ });
    return () => {
      controller.abort();
      loaded.forEach(player => player.close());
      setLocal(new Map());
    };
  }, [names]);
  return { current, select, local, replay, reduced, play:() => setReplay(r => ({ line:index, key:r.key+1 })) };
}
export const SequenceContext = createContext<ReturnType<typeof useLocalSequence> | null>(null);

export function SequenceFrame({ player, panel, play, started, onFailure }: {
  player:StoryTimeline; panel:StoryPanel; play:boolean; started:{current:number};
  onFailure:(player:StoryTimeline) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useClientLayoutEffect(() => {
    const node = canvas.current;
    const ctx = node?.getContext('2d');
    if (!node || !ctx) { onFailure(player); return; }
    const now = performance.now();
    const start = started.current || now;
    // Replacing a still after a slow local read must not restart its
    // independent CSS camera move or its slot's entry clock.
    if (play && now > start) {
      for (const motion of node.getAnimations()) motion.currentTime = now - start;
    }
    let previous = -Infinity;
    let request = 0;
    const frame = (stamp:number) => {
      if (player.closed) return;
      const elapsed = play ? Math.max(0, stamp - start) / 1000 : undefined;
      const { progress, entry } = sampleStoryKeyArt(panel, elapsed);
      const active = elapsed != null && (panel.end == null || elapsed < panel.end) && (progress < 1 || player.looping);
      const waiting = elapsed != null && elapsed < panel.start && previous !== -Infinity;
      // RAF timestamps on 60 Hz displays alternate between 16.6 and
      // 16.7 ms. Allow rounding without skipping every other refresh.
      if (!waiting && (!active || stamp - previous >= 16)) {
        try {
          const time = player.draw(ctx, entry, elapsed == null ? undefined : Math.max(0, elapsed - panel.start), active, panel.entryIndex);
          node.dataset.entry = String(entry);
          node.dataset.clock = String(time.live);
          previous = stamp;
        } catch {
          // A lost drawing buffer or failed first paint must leave the
          // reviewed still and navigation available. Replay can retry.
          onFailure(player);
          return;
        }
      }
      if (active) request = requestAnimationFrame(frame);
    };
    frame(now);
    return () => cancelAnimationFrame(request);
  }, [player, panel, play, started, onFailure]);
  return <canvas ref={canvas} width="1280" height="720" data-panel-bg="" />;
}

export function SequencePicker({ art, close }: { art:StoryTimeline['art']; close:()=>void }) {
  const { current, select, local, play, reduced } = useContext(SequenceContext)!;
  const t = useSiteText(STORY_TEXT);
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<'loading'|'error'>();
  async function load(element:HTMLInputElement) {
    const files = Array.from(element.files ?? []);
    element.value = '';
    if (!files.length) return;
    setStatus('loading');
    try {
      const { loadStorySequences } = await import('@/lib/story/storyPanelTimeline');
      const player = await loadStorySequences(files, art);
      if (!element.isConnected) { player.close(); return; }
      select(player);
      close();
    } catch { setStatus('error'); }
  }
  return <>
    <p>{t('reader.sequence.local', { file:art + '[ui].json' })}</p>
    <p>{t('reader.sequence.limit')}</p>
    {status === 'error' && <p role="alert">{t('reader.sequence.error')}</p>}
    <input hidden ref={input} type="file" multiple accept=".json,.png" onChange={event => void load(event.currentTarget)} />
    <input hidden ref={folder} type="file" multiple {...{ webkitdirectory:'' }} onChange={event => void load(event.currentTarget)} />
    <div>
      {!reduced && (current?.players.has(art) || local.has(art)) &&
        <button type="button" className="ghost btn-sm" onClick={() => { close(); play(); }}>{t('reader.sequence.replay')}</button>}
      <button type="button" className="ghost btn-sm" disabled={status === 'loading'}
        onClick={() => folder.current?.click()}>{t('reader.sequence.folder')}</button>
      <button type="button" className="ghost btn-sm" disabled={status === 'loading'}
        onClick={() => input.current?.click()}>{t('reader.sequence.choose')}</button>
      {current && <button type="button" className="ghost btn-sm" disabled={status === 'loading'}
        onClick={() => select(undefined)}>{t('reader.sequence.remove')}</button>}
    </div>
  </>;
}
