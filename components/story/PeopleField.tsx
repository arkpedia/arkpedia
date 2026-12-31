import Link from 'next/link';
import { useRouter } from 'next/router';
import { useId, useMemo, useRef, useState } from 'react';
import InfoPopover from '@/components/ui/InfoPopover';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { buildPeopleNetwork, PEOPLE_MAX_ZOOM, type PeopleNetwork } from '@/lib/story/peopleNetwork';
import type { StorySpeaker, StoryPeople } from '@/lib/story/nativeStory';
import { isChapterSpeaker, type Connection } from '@/lib/story/storyConnections';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { STORY_TEXT } from './strings';
import { Portrait, personUrl } from './PeopleProfile';
import { usePeopleCamera } from './usePeopleCamera';
import { projectPeople } from './peopleProjection';
import styles from './People.module.css';

interface Props {
  people: StoryPeople;
  person: StorySpeaker;
  links: Connection[];
  speakers: Map<string, StorySpeaker>;
  inspect: (pair: { a: StorySpeaker; b: StorySpeaker; count: number }) => void;
}

// Keep all speakers in the world, but use pixels for the distant population.
// Only named foreground anchors need React elements and loaded portraits.
function Population({ network, width, height, x0, y0, z }: {
  network: PeopleNetwork; width: number; height: number; x0: number; y0: number; z: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useClientLayoutEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext('2d');
    if (!context) return;
    const ratio = Math.min(1.5, devicePixelRatio);
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const style = getComputedStyle(canvas);
    context.strokeStyle = style.color;
    context.lineWidth = .8;
    context.globalAlpha = .14;
    context.beginPath();
    for (const edge of network.edges) {
      if (edge.minZoom > z * 2.7) continue;
      const a = network.byId.get(edge.a)!, b = network.byId.get(edge.b)!;
      const ax = x0 + a.x * z, ay = y0 + a.y * z, bx = x0 + b.x * z, by = y0 + b.y * z;
      if (ax < 0 || ax > width || ay < 0 || ay > height || bx < 0 || bx > width || by < 0 || by > height) continue;
      context.moveTo(ax, ay);
      context.lineTo(bx, by);
    }
    context.stroke();
    context.fillStyle = style.color;
    for (const { x, y, minZoom } of network.nodes) {
      const left = x0 + x * z, top = y0 + y * z;
      if (left < 0 || left > width || top < 0 || top > height) continue;
      const near = Math.min(1, z / (minZoom || 1));
      const size = (z < 1 ? 1.1 : .85) + 3.4 * near ** 1.5;
      context.globalAlpha = .24 + near * .52;
      context.beginPath();
      context.arc(left, top, size, 0, Math.PI * 2);
      context.fill();
    }
  }, [network, width, height, x0, y0, z]);
  return <canvas aria-hidden="true" ref={ref} />;
}

export default function PeopleField({ people, person, links, speakers, inspect }: Props) {
  const t = useSiteText(STORY_TEXT);
  const router = useRouter();
  const network = useMemo(() => buildPeopleNetwork(people), [people]);
  const camera = usePeopleCamera(network, person.id, links[0]?.speaker.id);
  const { surface, frame, lens, events, zoom, center, fit } = camera;
  const { nodes, threads, x0, y0, revealed, unlocked } = useMemo(
    () => projectPeople(network, links, person.id, lens, frame), [network, links, person, lens, frame]);
  const [hover, highlight] = useState<string>();
  const emphasized = threads.find(({ path }) => path === hover);
  const desc = useId();
  const nameOf = (s: StorySpeaker) => isChapterSpeaker(s) ? s.name + ' · ' + people.journeys[s.id][0].title : s.name;
  const recenter = t('people.center', { name: nameOf(person) });
  const focused = useRef<Element | null>(null);
  useClientLayoutEffect(() => {
    if (focused.current && !focused.current.isConnected && document.activeElement === document.body) {
      surface.current?.focus({ preventScroll: true });
    }
  }, [nodes, surface]);
  return <section className={styles.graph} data-short={frame.height < 360} aria-label={t('people.interactions')}>
    <div className={styles.field} ref={surface} tabIndex={0} role="group" aria-label={t('people.interactions')}
      id="people-network" data-network="" data-zoom={lens.zoom} data-center-x={lens.x} data-center-y={lens.y} data-overview={lens.zoom < 1.04} data-speakers={network.nodes.length} data-connections={network.edges.length}
      data-revealed={revealed} data-unlocked={unlocked} aria-describedby={desc}
      onFocus={event => { focused.current = event.target; }} onDragStart={event => event.preventDefault()}
      {...events} onClick={event => {
        if (event.target !== event.currentTarget) return;
        const { left, top } = event.currentTarget.getBoundingClientRect();
        let nearest = 7;
        let pick = '';
        for (const node of network.nodes) {
          const gap = Math.hypot(x0 + node.x * lens.zoom - event.clientX + left, y0 + node.y * lens.zoom - event.clientY + top);
          if (gap < nearest) { nearest = gap; pick = node.id; }
        }
        if (pick) void router.push(personUrl(pick), undefined, { shallow: true, scroll: false });
      }}>
      <Population {...frame} network={network} x0={x0} y0={y0} z={lens.zoom} />
      <svg className={styles.threads} aria-hidden="true">
        {threads.map(({ a, b, count, direct, path }) =>
          <path key={a.id + '/' + b.id} data-direct={direct} data-highlight={hover === a.id || hover === b.id || hover === path}
            d={path} strokeWidth={.95 + Math.min(3.5, Math.sqrt(count) * .14)} />)}
      </svg>
      {nodes.map(({ id, x, y, size, active, direct, direction, contextual }) => {
        const speaker = speakers.get(id)!;
        const name = nameOf(speaker);
        return <Link key={id} href={personUrl(id)} shallow scroll={false} prefetch={false}
          className={styles.node} data-person={id} data-endpoint={emphasized?.a.id === id || emphasized?.b.id === id} data-direct={direct} data-pinned={direction !== undefined}
          style={{ left: x, top: y, width: size, height: size }} title={name}
          aria-label={active ? recenter : t('chapter.person', { name })} aria-current={active || undefined}
          onMouseEnter={() => highlight(id)} onMouseLeave={() => highlight(undefined)}
          onFocus={() => highlight(id)} onBlur={() => highlight(undefined)}
          onClick={event => { if (active) { event.preventDefault(); center(); } }}>
          <Portrait speaker={speaker} />
          {direction !== undefined && <i aria-hidden="true" style={{ transform: 'rotate(' + direction + 'rad)' }} />}
          <strong>{speaker.name}</strong>
          {contextual && <small>{people.journeys[id][0].title}</small>}
        </Link>;
      })}
      {threads.map(({ a, b, x, y, count, direct, path }) => {
        const left = speakers.get(a.id)!, right = speakers.get(b.id)!;
        const label = direct ? t('people.inspect', { name: nameOf(right), count }) : t('people.pair', { a: nameOf(left), b: nameOf(right), count });
        return <button type="button" className={'btn-bare ' + styles.count} key={a.id + '/' + b.id}
          data-pair={a.id + '/' + b.id} data-direct={direct} title={label} aria-label={label} aria-haspopup="dialog"
          style={{ left: x, top: y }} onMouseEnter={() => highlight(path)} onMouseLeave={() => highlight(undefined)}
          onFocus={() => highlight(path)} onBlur={() => highlight(undefined)}
          onClick={event => { event.currentTarget.focus({ preventScroll: true }); inspect({ a: left, b: right, count }); }}><span>{count}</span></button>;
      })}
    </div>
    <div className={styles.graphHead}>
      <h2><span>{t('people.interactions')}</span></h2>
      <InfoPopover label={t('people.method')}><p>{t('people.hint')}</p><p>{t('people.explain')}</p><p>{t('people.scope')}</p><p>{t('people.keyboard')}</p></InfoPopover>
    </div>
    <div className={styles.hint} id={desc}>{t('people.hint')}<span>{t('people.keyboard')}</span></div>
    <div className={styles.controls}>
      {([
        [t('map.zoomOut'), 'M5 12h14', () => zoom(1 / 1.45), lens.zoom <= camera.min],
        [t('map.zoomIn'), 'M5 12h14M12 5v14', () => zoom(1.45), lens.zoom >= PEOPLE_MAX_ZOOM],
        [t('people.fit'), 'M8 4H4v4m12-4h4v4m0 8v4h-4M8 20H4v-4', fit, false],
        [recenter, 'M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 2v2m0 16v2M2 12h2m16 0h2M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0', center, false],
      ] as const).map(([label, path, invoke, disabled]) =>
        <button type="button" key={path} className="btn-bare" aria-label={label} title={label} onClick={invoke} aria-disabled={disabled}>
          <svg width="21" height="21" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
        </button>)}
    </div>
  </section>;
}
