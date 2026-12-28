import Link from 'next/link';
import { useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import ModalDialog from '@/components/ui/ModalDialog';
import XButton from '@/components/ui/XButton';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nativeReaderUrl } from '@/lib/story/nativeStory';
import { npcArtSource, npcArtUrl, type NpcArchive, type NpcEntry, type NpcProfile } from '@/lib/story/npcArchive';
import { horizontalSwipe } from '@/lib/ui/horizontalSwipe';
import { useImageViewport } from '@/lib/ui/useImageViewport';
import { STORY_TEXT } from './strings';
import styles from './NpcArtDialog.module.css';

export function NpcBio({ profile }: { profile: NpcProfile }) {
  const t = useSiteText(STORY_TEXT);
  return <details className={styles.bio}>
    <summary>{t('npc.reveal')}</summary>
    <div>{t(`npc.source.${profile.source}`)} · <strong lang="en">{profile.title}</strong></div>
    <p lang="en">{profile.text}</p>
  </details>;
}

function NpcInfo({ npc, fromPeople }: { npc: NpcEntry; fromPeople?: boolean }) {
  const t = useSiteText(STORY_TEXT);
  return <div className={styles.details} id="npc-details" role="region" aria-label={t('npc.info')} tabIndex={0}>
    {npc.aliases?.length ? <p><span className="label-tag">{t('npc.aliases')}</span><br />{npc.aliases.join(' · ')}</p> : null}
    {npc.profile && <NpcBio profile={npc.profile} />}
    {fromPeople ? npc.peopleId && <Link className="ghost" href={'/npcs?q=' + encodeURIComponent(npc.name)} prefetch={false}>{t('npc.title')}</Link> :
      npc.peopleId && <Link className="ghost" href={'/story/people?person=' + encodeURIComponent(npc.peopleId)} prefetch={false}>
        {t('chapter.person', { name: npc.name })}
      </Link>}
    {!npc.journeys.length ? <p>{t('npc.noLines')}</p> : <>
      <div className={styles.head}><h3>{t('npc.appearancesTitle')}</h3>
        {npc.journeys.length > 1 && <span>{t('people.lines', { count: npc.lines })}</span>}
      </div>
      {npc.journeys.map(({ chapter, recordTitle, title, firstPart, firstLine, lines }) => {
        const label = recordTitle || title;
        return <Link key={chapter} className={styles.appearance} prefetch={false}
          href={nativeReaderUrl(chapter, firstPart) + '#line-' + firstLine}
          title={t('people.first', { name: npc.name, story: label })}>
          <span>{label}{recordTitle && <small>{title}</small>}</span>
          <small>{t('people.lines', { count: lines })}</small>
        </Link>;
      })}
    </>}
  </div>;
}

interface Props {
  npc: NpcEntry;
  archive?: NpcArchive | null;
  fromPeople?: boolean;
  onClose: () => void;
  retryArchive?: () => void;
}

export default function NpcArtDialog({ npc, archive, fromPeople, onClose, retryArchive }: Props) {
  const t = useSiteText(STORY_TEXT);
  const [index, setIndex] = useState(0);
  const [details, setDetails] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState<string>();
  const [loaded, setLoaded] = useState<{ src: string; width: number; height: number }>();
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const count = npc.art.length;
  const gated = npc.artSpoiler && !reveal;
  const full = npcArtUrl(archive, npc, index);
  const src = !gated && full && failed !== full && failed !== npc.icon ? full : npc.icon;
  const portrait = src === npc.icon;
  const ready = loaded?.src === src;
  const { viewport, view, zoom, reset, handlers } = useImageViewport(ready ? loaded.width : 1, ready ? loaded.height : 1);
  const change = (by: number) => {
    if (count < 2 || gated) return;
    reset();
    setFailed(undefined);
    setIndex(value => (value + by + count) % count);
  };
  const retry = () => {
    if (!archive) retryArchive?.();
    setFailed(undefined);
    setAttempt(n => n + 1);
  };
  const alt = portrait ? t('npc.portraitAlt', { name: npc.name }) : t('npc.alt', { name: npc.name, number: index + 1 });
  return <ModalDialog className={styles.box} overlayClassName={styles.overlay} ariaLabel={t('npc.dialog', { name: npc.name })} onClose={onClose}>
    <div className={styles.content} data-details={details} onClickCapture={event => {
      // WebKit otherwise focuses the outer dialog on a pointer click, leaving
      // later arrow keys outside the viewer's keyboard controls.
      if (event.target instanceof Element) event.target.closest('button')?.focus({ preventScroll: true });
    }} onKeyDown={event => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || !viewport.current?.getClientRects().length) return;
      if (count > 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        change(event.key === 'ArrowLeft' ? -1 : 1);
      } else if (['+', '=', '-', '0', 'Home'].includes(event.key)) handlers.onKeyDown(event);
    }}>
      <div className={styles.top}>
        <h2 className="entity-title entity-title-name">{npc.name}</h2>
        <button type="button" className={'filter-chip ' + styles.toggle} aria-pressed={details} aria-controls="npc-details"
          onClick={() => setDetails(!details)}>{t('npc.info')}</button>
        <XButton label={t('npc.close')} onClick={onClose} />
      </div>
      <div className={styles.viewer}>
        <div className={styles.canvas}>
          <div ref={viewport} className={'image-viewport ' + styles.viewport} tabIndex={0} role="group"
            aria-label={t('npc.art')} aria-describedby="npc-art-help" data-zoom={view.scale} aria-busy={!ready && !failed}
            {...handlers} onKeyDown={event => {
              if (view.scale === 1 && count > 1 && ['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
              handlers.onKeyDown(event);
            }}
            onTouchStart={event => {
              swipe.current = count > 1 && view.scale === 1 && event.touches.length === 1
                ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
            }}
            onTouchCancel={() => { swipe.current = null; }}
            onTouchEnd={event => {
              const start = swipe.current;
              swipe.current = null;
              if (!start || event.touches.length || view.scale !== 1) return;
              const end = event.changedTouches[0];
              const by = horizontalSwipe(end.clientX - start.x, end.clientY - start.y);
              if (by) change(by);
            }}>
            {failed !== npc.icon && <ContentImg key={src + ':' + attempt} src={src} eager alt={alt}
              width={ready ? loaded.width : undefined} height={ready ? loaded.height : undefined} draggable={false}
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
              onLoad={event => setLoaded({ src, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
              onError={() => setFailed(src)} />}
            {!ready && !failed && <span className={styles.loading} role="status">{t('npc.loadingArt')}</span>}
          </div>
          {gated ? <button type="button" className={'ghost ' + styles.message} onClick={() => setReveal(true)}>{t('npc.revealArt')}</button> :
            (failed || archive === null) && <div className={styles.message}>
              <span role="status">{t(failed === npc.icon ? 'npc.failed' : 'npc.unavailable')}</span>
              <button className="ghost" type="button" onClick={retry}>{t('people.retry')}</button>
            </div>}
        </div>
        <div className={styles.tools}>
          {count > 1 && !gated && <div className={styles.variants}>
            <button type="button" className="ghost btn-icon" onClick={() => change(-1)} aria-label={t('npc.previous')}>
              <svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden="true"><path d="m13 4-6 6 6 6" /></svg>
            </button>
            <span aria-live="polite">{index + 1} / {count}</span>
            <button type="button" className="ghost btn-icon" onClick={() => change(1)} aria-label={t('npc.next')}>
              <svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden="true"><path d="m7 4 6 6-6 6" /></svg>
            </button>
          </div>}
          <div className={styles.zoom}>
            <button type="button" className="ghost btn-icon" aria-label={t('npc.zoomOut')} onClick={() => zoom(view.scale / 1.5)} disabled={!ready || view.scale <= 1}>−</button>
            <button type="button" className="ghost" aria-label={t('npc.fit')} title={t('npc.fit')} onClick={reset}>{Math.round(view.scale * 100)}%</button>
            <button type="button" className="ghost btn-icon" aria-label={t('npc.zoomIn')} onClick={() => zoom(view.scale * 1.5)} disabled={!ready || view.scale >= 5}>+</button>
          </div>
        </div>
        <span id="npc-art-help" className="visually-hidden">{t('npc.help')}</span>
        <small className={styles.credit}>{portrait ? t('npc.portraitCredit') : t('npc.credit', { source: npcArtSource(npc, index) })}</small>
      </div>
      <NpcInfo npc={npc} fromPeople={fromPeople} />
    </div>
  </ModalDialog>;
}
