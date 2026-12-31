import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import { serverCalendarTime, type GameServer } from '@/lib/time/servers.mjs';
import { formatDayMonth, formatDayMonthYear, formatNumber } from '@/lib/pulls/format';
import type { savingsTimeline } from '@/lib/pulls/savingsTimeline';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';
import styles from '@/styles/pulls/pulls-workspace.module.css';

type Position = { x: number; y: number };

// Prefer an exact date and only fan out sideways on a very long forecast
// where one column cannot fit all the 24px tap targets.
function markerOffset(origin: Position, placed: Position[], width: number, height: number) {
  const towardCentre = origin.y < height / 2 ? 1 : -1;
  for (let column = 0; column * 24 < width; column++) {
    for (const dx of column ? [24 * column, -24 * column] : [0]) {
      const x = origin.x + dx;
      if (x < 5 || x > width - 5) continue;
      for (const step of [0, 1, -1, 2, -2, 3, 4, 5]) {
        const dy = step * 24 * towardCentre;
        const y = origin.y + dy;
        if (y < 5 || y > height - 5) continue;
        if (placed.every(p => Math.abs(p.x - x) >= 24 || Math.abs(p.y - y) >= 24)) return { dx, dy };
      }
    }
  }
  return { dx: 0, dy: 0 };
}

export default function SavingsCurve({ samples, server }: {
  samples: ReturnType<typeof savingsTimeline>;
  server: GameServer;
}) {
  const timingLabel = useTimingLabel();
  const locale = useSiteLocale();
  const t = useSiteText(PULLS_TEXT);
  const [active, setActive] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 320, height: 84 });
  const hasSamples = samples.length > 0;
  useEffect(() => {
    if (!plot.current) return;
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, [hasSamples]);
  if (!hasSamples) return null;

  // Always anchor the zero line. The peak immediately before a debit can
  // be higher than any closing balance, including the final one.
  const low = Math.min(0, ...samples.map(s => s.remaining));
  const high = Math.max(0, ...samples.map(s => s.before));
  const y = (value: number) => high > low ? 90 - 80 * (value - low) / (high - low) : 50;
  const first = samples[0];
  const last = samples[samples.length - 1];
  const duration = last.time - first.time;
  // The SVG and scrub surface leave five pixels at either edge so even
  // a debit at the final instant has a complete stroke and marker.
  const left = (x: number) => `calc(${x}% + ${5 - x / 10}px)`;
  const points = samples.map(s => ({ ...s, x: duration ? (s.time - first.time) * 100 / duration : 100 }));
  // Lift the green pen at each deadline. Only the red vertical stroke
  // connects the pre-spend peak and post-spend balance at that instant.
  const gains = points.map((p, i) => (i ? 'L' : 'M') + p.x + ',' + y(p.before)
    + (p.drop ? 'M' + p.x + ',' + y(p.remaining) : '')).join(' ');
  const net = points.flatMap(p => p.drop
    ? [p.x + ',' + y(p.before), p.x + ',' + y(p.remaining)]
    : [p.x + ',' + y(p.remaining)]).join(' ');
  const nearest = (percent: number) => points.reduce((best, p, i) =>
    Math.abs(p.x - percent) < Math.abs(points[best].x - percent) ? i : best, 0);
  const endIndex = points.length - 1;
  const ticks = new Set([0, endIndex]);
  // Prefer dates the reader budgeted for. Keep adjacent labels distinct
  // even when two banners end only hours apart.
  const room = (index: number, gap: number) => [...ticks].every(i => Math.abs(points[i].x - points[index].x) >= gap);
  points.forEach((p, index) => {
    if (p.banners.length && room(index, 14)) ticks.add(index);
  });
  points.forEach((p, index) => {
    if (p.markers.length && room(index, 14)) ticks.add(index);
  });
  for (const x of [25, 50, 75]) {
    const index = nearest(x);
    if (Math.abs(points[index].x - x) < 5 && room(index, 18)) ticks.add(index);
  }
  const compact = [...ticks].reduce((best, i) => Math.abs(points[i].x - 50) < Math.abs(points[best].x - 50) ? i : best, 0);
  const selection = Math.max(0, Math.min(endIndex, active ?? endIndex));
  const point = points[selection];
  const balance = (amount: number) => t(amount < 0 ? 'curve.short' : 'curve.balance', { count: formatNumber(Math.abs(amount)) });
  const stamp = formatDayMonthYear(point.day, locale) + ' · ' + serverCalendarTime(new Date(point.time), server).toISOString().slice(11, 16);
  const breakdown = point.planned ? [
    t('curve.planned', { count: formatNumber(point.planned) }),
    point.free && t('curve.free', { count: formatNumber(point.free) }),
    point.tickets && t('curve.tickets', { count: formatNumber(point.tickets) }),
    t('curve.spent', { count: formatNumber(point.spent) }),
  ].filter(Boolean).join(' · ') : '';
  const describe = (marker: typeof point.markers[number]) => [
    bannerDisplayName(marker.name),
    marker.pulls ? t('curve.pull', { count: formatNumber(marker.pulls) }) : t('curve.skip'),
    marker.featured.join(' · '),
    timingLabel(marker.timing),
  ].filter(Boolean).join(' · ');
  const cumulative = breakdown && t('curve.toDate', { breakdown });
  const valueText = [...point.markers.map(describe), stamp, point.drop && t('curve.debit', { count: formatNumber(point.drop) }),
    balance(point.remaining), cumulative].filter(Boolean).join(' · ');
  const placed: Position[] = [];
  const markers = points.flatMap((p, index) => p.markers.map(marker => {
    const origin = { x: 5 + p.x * (size.width - 10) / 100, y: y(p.remaining) * size.height / 100 };
    const { dx, dy } = markerOffset(origin, placed, size.width, size.height);
    placed.push({ x: origin.x + dx, y: origin.y + dy });
    return <button key={marker.name} type="button" className={`btn-bare ${styles.sample}`}
      style={{ left: left(p.x), top: y(p.remaining) + '%', transform: `translate(${dx}px, ${dy}px)` }}
      data-active={active === index || undefined}
      data-spend={marker.pulls > 0 || undefined}
      aria-label={[describe(marker), formatDayMonthYear(p.day, locale), balance(p.remaining)].join(' · ')}
      onFocus={() => setActive(index)} onBlur={() => setActive(null)}
      onPointerEnter={() => setActive(index)}
      onPointerLeave={event => {
        if (event.pointerType === 'mouse' && !event.currentTarget.matches(':focus-visible')) setActive(null);
      }}
      onClick={() => setActive(index)} onKeyDown={event => { if (event.key === 'Escape') setActive(null); }}>
      {(dx !== 0 || dy !== 0) && <span aria-hidden="true" className={styles.markerStem}
        style={{ width: Math.hypot(dx, dy), rotate: `${Math.atan2(-dy, -dx)}rad` }} />}
    </button>;
  }));
  function inspect(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) * 100 / box.width;
    // Make even an end-of-day spend lying close to a normal sample easy to inspect.
    const closestSpend = points.reduce((best, p, i) => (p.markers.length || p.banners.length) &&
      (best === -1 || Math.abs(p.x - x) < Math.abs(points[best].x - x)) ? i : best, -1);
    setActive(closestSpend >= 0 && Math.abs(points[closestSpend].x - x) * box.width <= 700 ? closestSpend : nearest(x));
  }
  return <figure className={styles.curve} aria-label={t('curve.label')}>
    <div ref={plot} className={styles.plot}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polygon fill="currentColor" fillOpacity=".14" points={`0,${y(0)} ${net} 100,${y(0)}`} />
        <line x1="0" x2="100" y1={y(0)} y2={y(0)} stroke="var(--danger)" strokeDasharray="1 4"
          strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <path fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="2" vectorEffect="non-scaling-stroke" d={gains} />
        {points.map(p => p.drop > 0 && <line key={p.time} x1={p.x} x2={p.x} y1={y(p.before)} y2={y(p.remaining)}
          stroke="var(--danger)" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
      </svg>
      <div role="slider" tabIndex={0} className={styles.curveScrub}
        aria-label={t('curve.label')} aria-valuetext={valueText}
        aria-valuemin={0} aria-valuemax={endIndex} aria-valuenow={selection}
        onFocus={() => setActive(selection)} onBlur={() => setActive(null)}
        onKeyDown={event => {
          const actions: Record<string, number> = {
            Home: 0, End: endIndex, ArrowLeft: selection - 1, ArrowDown: selection - 1,
            ArrowRight: selection + 1, ArrowUp: selection + 1, PageUp: selection + 5, PageDown: selection - 5,
          };
          if (event.key === 'Escape') { setActive(null); return; }
          if (!Object.hasOwn(actions, event.key)) return;
          event.preventDefault();
          setActive(Math.min(endIndex, Math.max(0, actions[event.key])));
        }}
        onPointerDown={event => {
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          inspect(event);
        }}
        onPointerMove={inspect}
        onPointerLeave={event => {
          if (event.pointerType === 'mouse' && !event.currentTarget.matches(':focus-visible')) setActive(null);
        }}
      />
      {markers}
      {active !== null && <>
        {!point.markers.length && <span className={styles.cursor} style={{ left: left(point.x) }} aria-hidden="true">
          <b data-spend={point.drop > 0 || undefined} style={{ top: y(point.remaining) + '%' }} />
        </span>}
        <span className={styles.curveTip} style={{ left: `clamp(0px, ${point.x}% - 140px, 100% - 280px)` }} aria-hidden="true">
          {point.markers.map(marker => <strong key={marker.name}>{describe(marker)}<br /></strong>)}
          {stamp}<br />{point.drop > 0 && <>{formatNumber(point.before)} − {formatNumber(point.drop)} = </>}
          <strong>{balance(point.remaining)}</strong>
          {!point.markers.length && cumulative && <><br />{cumulative}</>}
        </span>
      </>}
    </div>
    <figcaption>{points.map((p, i) => ticks.has(i) && <span key={p.time} data-compact={i === 0 || i === endIndex || (i === compact && Math.abs(p.x - 50) < 23) || undefined} style={{ left: p.x + '%' }}>
      <time dateTime={p.day}>{formatDayMonth(p.day, locale)}</time>
      <b className={p.remaining < 0 ? styles.negative : undefined}>{formatNumber(p.remaining)}</b>
    </span>)}</figcaption>
  </figure>;
}
