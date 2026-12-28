import { useRef, type RefObject } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { countryLabel, TERRA_LANDMARKS, TERRA_SITE_NAMES } from '@/lib/story/terraAtlas';
import { CAPTION_ANCHORS, crossesBox, planCaptions, type Slot } from '@/lib/story/terraCaptions';
import type { Camera } from '@/lib/story/terraDetail';
import type { Frame, Point } from '@/lib/story/terraLayout';
import styles from './TerraMap.module.css';

interface Props {
  ready: string[]; title: (story: string) => string;
  surface: RefObject<HTMLDivElement | null>; live: RefObject<Camera>;
  update: RefObject<(() => void) | null>;
  scale: number; frame: Frame; center: Point;
  active?: string;
}

// Some references list the vignette before its setting.
const alternatePlace = new Set(['act13d0', 'act15d5', 'act11mini', 'act20mini']);
const ids = Object.keys(CAPTION_ANCHORS);

// Keep the model as the one accessible button. Native labels use that
// same button's activation, pointer capture and drag cancellation.
export function TerraCaptions({ ready, surface, scale, frame, center, live, update, active, title }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const available = useRef(new Set(ready));
  const { x, y } = center;
  useClientLayoutEffect(() => {
    available.current = new Set(ready);
    update.current?.();
  }, [ready, update]);
  useClientLayoutEffect(() => {
    const view = surface.current!;
    const labels = Array.from(root.current!.querySelectorAll('label'));
    const byId = new Map(labels.map((label, i) => [ids[i], label]));
    const pins = Array.from(view.querySelectorAll<HTMLButtonElement>('[data-pin]'));
    const controls = Array.from(view.closest('[data-terra]')!.querySelectorAll<HTMLElement>(`.${styles.zoom}, .${styles.ribbon}`));
    let obstacles: DOMRect[] = [];
    let slots: Slot[] = [];
    let origin = { x: 0, y: 0 };
    const paint = () => {
      const camera = live.current;
      const k = camera.scale * scale;
      for (const slot of slots) {
        const label = byId.get(slot.id)!;
        const was = label.hasAttribute('data-shown');
        // A small dead band on entry avoids flutter near a zoom threshold.
        const left = origin.x + (slot.x - x) * k + camera.x + slot.dx;
        const top = origin.y + (slot.y - y) * k + camera.y + slot.dy;
        const right = left + slot.width, bottom = top + slot.height;
        function fits(l: number, t: number, r: number, b: number, edge: number) {
          return l > origin.x - frame.width / 2 + edge && r < origin.x + frame.width / 2 - edge &&
            t > origin.y - frame.height / 2 + edge && b < origin.y + frame.height / 2 - edge &&
            !obstacles.some(rect => crossesBox(rect, { left: l - edge, right: r + edge, top: t - edge, bottom: b + edge }));
        }
        const shown = k >= slot.min + (was ? 0 : .05) && available.current.has(slot.id) &&
          fits(left, top, right, bottom, was ? 4 : 8);
        if (shown !== was) label.toggleAttribute('data-shown', shown);
        const detail = slot.place;
        if (!shown || !detail) continue;
        const prev = label.hasAttribute('data-place-shown');
        const l = (left + right - detail.width) / 2, t = detail.above ? top - 1 - detail.height : bottom + 1;
        const visible = k >= detail.min + (prev ? 0 : .05) && fits(l, t, l + detail.width, t + detail.height, prev ? 4 : 8);
        if (prev !== visible) label.toggleAttribute('data-place-shown', visible);
      }
    };
    // Recompute only when a font, language or layout changes. During
    // gestures no DOM geometry reads or React updates are necessary.
    const measure = () => {
      const rect = view.getBoundingClientRect();
      origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      obstacles = controls.map(el => el.getBoundingClientRect());
      const size = (el: HTMLElement) => ({ width: el.offsetWidth, height: el.offsetHeight });
      const places = pins.map(el => ({ ...countryLabel(el.dataset.pin!, true), ...size(el) }));
      const sizes = new Map<string, Frame>(), details = new Map<string, Frame>();
      for (const [id, label] of byId) {
        if (label.textContent) sizes.set(id, size(label));
        if (label.firstElementChild) details.set(id, size(label.firstElementChild as HTMLElement));
      }
      slots = planCaptions(sizes, places, details);
      for (const [i, label] of labels.entries()) {
        const slot = slots.find(s => s.id === ids[i]);
        if (!slot) { label.removeAttribute('data-shown'); continue; }
        label.dataset.captionMin = String(slot.min);
        label.toggleAttribute('data-above', !!slot.place?.above);
        if (!slot.place) label.removeAttribute('data-place-shown');
        label.style.transform = `translate(${slot.x}px,${slot.y}px) scale(var(--story-inverse)) translate(${slot.dx}px,${slot.dy}px)`;
      }
      paint();
    };
    update.current = paint;
    measure();
    const observer = new ResizeObserver(measure);
    for (const el of [...labels, ...root.current!.querySelectorAll('[data-story-place]'), ...pins, ...controls]) observer.observe(el);
    return () => { update.current = null; observer.disconnect(); };
  }, [surface, scale, frame, x, y, update, live]);

  return <div ref={root} aria-hidden="true">
    {ids.map(id => {
      const story = TERRA_LANDMARKS[id].story, name = title(story);
      const width = CAPTION_ANCHORS[id][3];
      const place = TERRA_SITE_NAMES[story]?.[alternatePlace.has(story) ? 1 : 0];
      return <label key={id} data-story-caption={id} data-site-title={active === id ? '' : undefined}
        data-compact={width || undefined} style={width ? { maxWidth: width } : undefined}
        htmlFor={`terra-landmark-${id}`} className={styles.storyCaption}>
        {name}{place && !name.includes(place) && <span data-story-place={place} />}
      </label>;
    })}
  </div>;
}
