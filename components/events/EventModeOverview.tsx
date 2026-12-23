import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ContentImg } from '@/components/content/ContentImage';
import SkinZoomOverlay from '@/components/skins/SkinZoomOverlay';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { guideThumbnail, modeGuideTopics } from '@/lib/events/modeGuideTopics';
import type { ModeDetails } from '@/lib/events/modeDetails';
import { useSiteLabel, useSiteText } from '@/lib/i18n/useSiteText';
import { operatorHref } from '@/lib/operators/operatorHref';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { horizontalSwipe } from '@/lib/ui/horizontalSwipe';
import { EVENT_TEXT } from './strings';
import styles from './EventModeOverview.module.css';

type Panel = { image: string; title: string; description?: string; width?: number; height?: number };

type Step = (by: -1 | 1) => void;

function GuideArrows({ step, position }: { step: Step; position?: string }) {
  const label = useSiteLabel('polls');
  return <div className={styles.arrows}>
    <button type="button" className="ghost btn-icon" aria-label={label('image.previous', 'Previous')} onClick={() => step(-1)}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m12 5-5 5 5 5" /></svg>
    </button>
    {position && <span className="skin-zoom-position" aria-live="polite">{position}</span>}
    <button type="button" className="ghost btn-icon" aria-label={label('image.next', 'Next')} onClick={() => step(1)}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m8 5 5 5-5 5" /></svg>
    </button>
  </div>;
}

function arrowStep(event: KeyboardEvent) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  return event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : undefined;
}

/** Official illustrations stay readable at full size; captions provide a text alternative. */
export function EventGallery({ panels, grouped = false }: { panels: Panel[]; grouped?: boolean }) {
  const text = useSiteText(EVENT_TEXT);
  const [index, setIndex] = useState<number | null>(null);
  const opened = index === null ? null : panels[index];
  const count = panels.length;
  const step = useCallback<Step>(by => setIndex(i => i === null ? null : (i + by + count) % count), [count]);
  useEffect(() => {
    if (!opened || count < 2) return;
    // A click or drag on the artwork clears button focus. Keep the viewer's keys
    // active until it closes, including when the browser targets the body.
    const key = (event: KeyboardEvent) => {
      const by = arrowStep(event);
      if (!by || (event.target !== document.body && !(event.target instanceof Element && event.target.closest('.skin-zoom-overlay')))) return;
      event.preventDefault();
      step(by);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [count, opened, step]);
  return <>
    <div className={grouped ? `event-mode-gallery ${styles.gallery}` : 'event-mode-gallery'}>
      {panels.map((panel, i) => <figure className="event-mode-panel" key={panel.image}>
        <button type="button" className="btn-bare directory-card lift event-mode-image" aria-label={text('mode.enlarge', { panel: panel.title })} aria-haspopup="dialog" onClick={event => { event.currentTarget.focus({ preventScroll: true }); setIndex(i); }}>
          <ContentImg src={grouped ? guideThumbnail(panel.image) : panel.image} alt={panel.title} width={panel.width} height={panel.height} />
          {grouped && <svg className={styles.zoom} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="10" cy="10" r="7" />
            <path d="M15 15l6 6M10 6v8M6 10h8" />
          </svg>}
        </button>
        {panel.description !== undefined && <figcaption><h3>{panel.title}</h3>{panel.description && <p>{panel.description}</p>}</figcaption>}
      </figure>)}
    </div>
    {/* The glass panel's backdrop filter would otherwise contain the fixed viewer. */}
    {opened && index !== null && createPortal(
      <SkinZoomOverlay image={opened.image} name={opened.title} dynamic={null}
        gallery={{
          navigation: count > 1 && <GuideArrows step={step} position={`${index + 1} / ${count}`} />,
          onSwipe: count > 1 ? step : undefined,
          lightBackground: false,
        }}
        onClose={() => setIndex(null)} />,
      document.body,
    )}
  </>;
}

export default function EventModeOverview({ mode }: { mode: ModeDetails }) {
  const text = useSiteText(EVENT_TEXT);
  const hold = useSwitchHold(mode.title);
  const [selected, setSelected] = useState(0);
  const topics = modeGuideTopics(mode);
  const current = topics[selected] ? selected : 0;
  const topic = topics[current];
  const operator = mode.rewardOperator;
  const touch = useRef<{ x: number; y: number } | null>(null);
  const choose = (value: number) => {
    hold.capture();
    setSelected(value);
  };
  const changeTopic: Step = by => {
    const next = (current + by + topics.length) % topics.length;
    const guide = hold.ref.current;
    const tabs = guide?.querySelectorAll<HTMLButtonElement>('[aria-pressed]');
    if (guide?.contains(document.activeElement) && document.activeElement?.matches('[aria-pressed], .event-mode-image')) {
      tabs?.[next]?.focus({ preventScroll: true });
    }
    // A swipe deep in a long topic must not strand the reader below a shorter one.
    if (guide && guide.getBoundingClientRect().top < 0) guide.scrollIntoView({ block: 'start', behavior: 'instant' });
    choose(next);
  };
  useEffect(() => {
    if (topics.length < 2) return;
    const key = (event: KeyboardEvent) => {
      const by = arrowStep(event);
      const guide = hold.ref.current;
      if (!by || !guide) return;
      // The closed mobile drawer stays mounted as a hidden dialog.
      const modals = document.querySelectorAll('[aria-modal="true"], dialog[open]');
      if (Array.from(modals).some(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible')) return;
      const target = event.target;
      if (target !== document.body && (!(target instanceof HTMLButtonElement) || !guide.contains(target))) return;
      const rect = guide.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= innerHeight) return;
      event.preventDefault();
      changeTopic(by);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const announcement = <a className="ghost btn-sm" href={mode.source} target="_blank" rel="noopener noreferrer">{text('mode.announcement')}</a>;

  if (topic) return <div className={styles.overview}>
    <div className={`panel event-section-card artwork-glass ${mode.rewards ? styles.summary : ''}`}>
      <div>
        <div className={styles.head}>
          <h2>{text('section.overview')}</h2>
          {announcement}
        </div>
        <p>{mode.description[0]}</p>
        {mode.unlock && <p className={styles.unlock}><strong>{text('mode.unlock')}</strong> {mode.unlock}</p>}
      </div>
      {mode.rewards && <div className={styles.reward}>
        {operator && <Link className="directory-card lift" href={operatorHref(operator.name, null)} prefetch={false}>
          <ContentImg src={getOperatorIconPath(operator)} alt={operator.name} width={92} height={92} />
        </Link>}
        <div>
          <h2>{text('mode.rewards')}</h2>
          <p>{mode.rewards}</p>
        </div>
      </div>}
    </div>
    <div className={`panel event-section-card artwork-glass ${styles.guide}`} ref={hold.ref} style={hold.style}
      onTouchStart={event => {
        // React portals bubble to this component even though the viewer is outside the panel.
        const first = event.touches[0];
        touch.current = event.touches.length === 1 && event.currentTarget.contains(event.target as Node)
          ? { x: first.clientX, y: first.clientY } : null;
      }}
      onTouchCancel={() => { touch.current = null; }}
      onTouchEnd={event => {
        const start = touch.current;
        touch.current = null;
        if (!start || topics.length < 2 || event.touches.length) return;
        const dx = event.changedTouches[0].clientX - start.x;
        const dy = event.changedTouches[0].clientY - start.y;
        const by = horizontalSwipe(dx, dy);
        if (by) changeTopic(by);
      }}>
      <div className={styles.head}>
        <h2>{text('mode.guide')}</h2>
        <div className={styles.actions}>
          {topics.length > 1 && <GuideArrows step={changeTopic} />}
          <a className="ghost btn-sm" href={topic.url} aria-label={`${topic.label} · ${text('mode.originalPost')}`} target="_blank" rel="noopener noreferrer">{text('mode.originalPost')}</a>
        </div>
      </div>
      <SegmentedControl label={text('mode.guide')} value={current}
        options={topics.map(({ label }, value) => ({ label, value }))}
        onChange={choose} />
      <EventGallery panels={topic.panels} grouped />
    </div>
  </div>;

  return <>
    <p>{mode.description[0]}</p>
    <dl className="event-mode-facts">
      {mode.globalLaunch && <div><dt>{text('mode.globalLaunch')}</dt><dd>{mode.globalLaunch}</dd></div>}
      {mode.unlock && <div><dt>{text('mode.unlock')}</dt><dd>{mode.unlock}</dd></div>}
      <div><dt>{text('mode.availability')}</dt><dd>{text('mode.permanent')}</dd></div>
    </dl>
    {mode.rewards && <><h3>{text('mode.rewards')}</h3><p>{mode.rewards}</p></>}
    <div className="event-mode-links" aria-label={text('mode.sources')}>
      {announcement}
      {mode.guides?.map(guide => <a className="ghost" key={guide.url} href={guide.url} target="_blank" rel="noopener noreferrer">{guide.label} ↗</a>)}
    </div>
    {mode.panels?.length ? <>
      <h2>{text('mode.guide')}</h2>
      <p className="hint">{text('mode.guideHint')}</p>
      <EventGallery panels={mode.panels} />
    </> : mode.description.slice(1).map(line => <p key={line}>{line}</p>)}
  </>;
}
