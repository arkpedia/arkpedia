import { useMemo, useRef, useState, type CSSProperties, type RefCallback, type RefObject } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { TERRA_LANDMARKS } from '@/lib/story/terraAtlas';
import { localZoom, type Camera } from '@/lib/story/terraDetail';
import type { TerraNode } from '@/lib/story/terraGraph';
import type { StoryLibraryEntry } from '@/lib/story/storyLibrary';
import type { TerraLayerState } from './useTerraLayers';
import styles from './TerraMap.module.css';

interface Props {
  observeStop: RefCallback<HTMLButtonElement>;
  marks: TerraLayerState['marks'];
  area: number; setArea: (mask: number) => void; ready: string[];
  nodes: TerraNode[]; extras: StoryLibraryEntry[]; open: (story: string) => void;
  scale: number; surface: RefObject<HTMLDivElement | null>;
  live: RefObject<Camera>; update: RefObject<(() => void) | null>;
  title: (n: TerraNode) => string; select: (n: TerraNode) => void;
}

/** Only nearby, fully decoded models become interactive. Browsing the
 * terrain leaves reading progress, keyboard focus and story artwork alone. */
export function TerraLocal({ observeStop, marks, area, setArea, ready, nodes, extras, open, surface, live, update, scale, title, select }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const liveArea = useRef(area);
  const quietUntil = useRef(0);
  const [hovered, setHovered] = useState('');
  const [focused, setFocused] = useState('');
  const byStory = useMemo(() => new Map(nodes.map(n => [n.link?.story, n])), [nodes]);
  useClientLayoutEffect(() => {
    if (!hovered) return;
    const clear = () => setHovered('');
    window.addEventListener('blur', clear);
    return () => window.removeEventListener('blur', clear);
  }, [hovered]);
  useClientLayoutEffect(() => {
    const el = layer.current!;
    update.current = () => {
      quietUntil.current = performance.now() + 150;
      setHovered('');
      const camera = live.current;
      const mask = Number(localZoom(camera.scale, !!liveArea.current));
      if (mask !== liveArea.current) {
        liveArea.current = mask;
        setArea(mask);
      }
      el.style.setProperty('--story-inverse', String(1 / (camera.scale * scale)));
    };
    update.current();
    return () => { update.current = null; };
  }, [scale, update, live, setArea]);

  return <div ref={layer} className={styles.local} data-local-area={area}>
    {ready.map(key => {
      if (!TERRA_LANDMARKS[key]) return null;
      const { bounds: [left, top, right, bottom], outline, story, localOnly } = TERRA_LANDMARKS[key];
      if (localOnly && !area) return null;
      const node = byStory.get(story) ?? extras.find(entry => entry.id === story);
      if (!node) return null;
      const description = marks.describe(marks.sites.get(key));
      const label = 'arcId' in node ? title(node) : node.title;
      // Rectangular hit areas cover neighbouring tiles at the corners.
      const shape = outline.map(([x, y]) => [(x - left).toFixed(2), (y - top).toFixed(2)]);
      return <button type="button" key={key} ref={observeStop} tabIndex={-1} id={`terra-landmark-${key}`} data-landmark={key} data-local-landmark={localOnly ? key : undefined}
        className={`btn-bare ${styles.painting}`} aria-label={label} aria-describedby={description ? 'layer-site-' + key : undefined}
        onPointerEnter={event => {
          if (event.pointerType !== 'touch' && performance.now() > quietUntil.current && !event.buttons && !surface.current?.hasAttribute('data-drag')) setHovered(key);
        }}
        data-hovered={hovered === key ? '' : undefined}
        onPointerLeave={() => setHovered('')} onPointerCancel={() => setHovered('')}
        onFocus={() => setFocused(key)} onBlur={() => setFocused('')} onClick={() => 'arcId' in node ? select(node) : open(node.id)}
        style={{ '--silhouette': 'polygon(' + shape.map(([x, y]) => x + 'px ' + y + 'px').join(',') + ')',
          transform: `translate(${left}px, ${top}px)`, width: right - left, height: bottom - top } as CSSProperties}>
        {description && <i hidden id={'layer-site-' + key}>{description}</i>}
        {(hovered === key || focused === key) && <svg aria-hidden="true" width="100%" height="100%">
          <polygon points={shape.map(pair => pair.join(',')).join(' ')} />
        </svg>}
      </button>;
    })}
  </div>;
}
