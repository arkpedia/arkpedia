import { fetchAsset } from '@/lib/assets/assetRetry';
import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import ModalDialog from '@/components/ui/ModalDialog';
import SearchInput from '@/components/ui/SearchInput';
import XButton from '@/components/ui/XButton';
import { TERRA_LANDMARKS, terraSearchKey } from '@/lib/story/terraAtlas';
import preview from '@/lib/story/terraPreviews.json';
import { horizontalSwipe } from '@/lib/ui/horizontalSwipe';
import { useImageViewport } from '@/lib/ui/useImageViewport';
import { LOCAL_STORY, storyReleaseUrl } from '@/lib/story/storyRelease';
import { canShowTerraReview, TERRA_REVIEW_ROOT } from '@/lib/story/terraReview';
import { navisDetails, navisId } from './terraNavisDetails';
import type { DetailSelection } from './terraModelDetails';
import styles from './TerraReferences.module.css';

const directory = (LOCAL_STORY ? TERRA_REVIEW_ROOT : storyReleaseUrl('story-map')) + '/references/';
const words = {
  art: 'Reference art', browse: 'All stories', gallery: 'Story art gallery', return: 'Back to art',
  close: 'Close reference gallery', loading: 'Loading artwork…', failed: 'Artwork unavailable', retry: 'Retry',
  source: 'Arknights art © Hypergryph / Yostar', model: 'Arkpedia miniature', previous: 'Previous image',
  next: 'Next image', enlarge: 'Enlarge', zoomIn: 'Zoom in on artwork', zoomOut: 'Zoom out of artwork',
  fit: 'Fit artwork', search: 'Search stories and places', none: 'No matching stories or places.',
  help: 'Use the left and right keys to change images. Zoom with plus and minus. Press 0 to fit.',
  details: 'Model details', reveal: 'Reveal scene', spoilers: 'Possible spoilers',
  note: 'Artwork may contain spoilers. Miniatures can combine several scenes.',
};
interface Picture {
  full: string; thumb: string; kind: string; credit: string; filename: string; alt: string;
  width: number; height: number;
}
// Keep the extra illustration out of the general gallery until a reader
// chooses this detail. The panel shows a close-up of the lantern first.
const lanternArt = LOCAL_STORY ? '/local-terra-details-v1/27_i31.webp?v=295eaf863d71d2a3ab5c' : storyReleaseUrl('story-map/details/27_i31.webp');
const lantern: Picture = {
  full: lanternArt, thumb: lanternArt, kind: 'Illustration', credit: 'Stultifera Navis',
  filename: navisDetails.lantern.image, alt: navisDetails.lantern.alt, width: 1600, height: 900,
};
const imageUrl = (path: string) => path === lanternArt ? path : directory + (LOCAL_STORY ? path : path.split('?')[0]);
interface Entry {
  key: string; story: string; name: string; title: string; region: string; context: string;
}
interface Scene extends Entry { revision: string; caption: string; images: Picture[] }
interface Contents { revision: string; index: (Entry & { terms: string })[] }

// A stale or failed local refresh must never show the previous story under a new title.
function useReferenceFile<T extends Scene | Contents>(file: string, initial?: T) {
  const [result, setResult] = useState<{ file: string; value?: T }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (initial) return;
    const request = new AbortController();
    fetchAsset(directory + file + '.json' + (LOCAL_STORY ? '?v=' + preview.revision : ''), { signal: request.signal, cache: LOCAL_STORY ? 'no-store' : 'default' })
      .then(async response => {
        if (!response.ok) throw new Error();
        const value: T = await response.json();
        const matches = 'index' in value ? file === 'index' && Array.isArray(value.index)
          : file === value.key && value.story === TERRA_LANDMARKS[file]?.story && value.images?.length >= 3;
        if (!matches || value.revision !== preview.revision) throw new Error();
        if (!request.signal.aborted) setResult({ file, value });
      })
      .catch(() => { if (!request.signal.aborted) setResult({ file }); });
    return () => request.abort();
  }, [file, initial, attempt]);
  return {
    value: initial ?? (result?.file === file ? result.value : undefined),
    failed: result?.file === file && !result.value,
    retry: () => { setResult(undefined); retry(n => n + 1); },
  };
}

function Status({ failed, retry }: { failed: boolean; retry: () => void }) {
  return <div className={styles.status} role="status">{failed ? words.failed : words.loading}
    {failed && <button type="button" className="ghost" onClick={retry}>{words.retry}</button>}
  </div>;
}

function Thumbnail({ image }: { image: Picture }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span>{image.kind}</span> :
    <ContentImg alreadyPinned src={imageUrl(image.thumb)} alt={image.alt} width={image.width} height={image.height}
      draggable={false} onError={() => setFailed(true)} />;
}

function Chevron({ back = false }: { back?: boolean }) {
  return <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" fill="none">
    <path d={back ? 'm13 4-6 6 6 6' : 'm7 4 6 6-6 6'} />
  </svg>;
}

type Open = { position: number; browsing?: boolean };
type ViewerKeys = (event: KeyboardEvent<HTMLDivElement>) => void;

type TrayProps = { siteId: string; details?: DetailSelection; hot?: string };

function DetailTray({ details, hot, scene, open }: {
  details: DetailSelection; hot?: string; scene: Scene; open: (value: Open) => void;
}) {
  const { selected, choose, highlight, notes, parts } = details;
  const part = notes[selected];
  const position = scene.images.findIndex(image => image.filename === part.image);
  const image = scene.images[position];
  const reveal = scene.key === navisId && selected === 'lantern';
  return <>
    <div className={styles.panelHead}>
      <span>{words.details}</span>
      <button type="button" className="btn-bare" aria-haspopup="dialog" onClick={() => open({ position: 0, browsing: true })}>
        {words.browse}<Chevron />
      </button>
    </div>
    <div className={styles.selector} role="group" aria-label={words.details}>
      {parts.map(id => <button key={id} className="btn-bare" type="button" data-model-detail={id}
        aria-pressed={selected === id} aria-controls="terra-detail" data-highlight={hot === id || undefined}
        aria-label={notes[id].title} onClick={() => choose(id)}
        onPointerEnter={e => { if (e.pointerType !== 'touch') highlight(id); }} onPointerLeave={() => highlight()}
        onFocus={e => { if (e.currentTarget.matches(':focus-visible')) highlight(id); }} onBlur={() => highlight()}>
        {notes[id].label}
      </button>)}
    </div>
    <div className={styles.detail} data-part={selected} id="terra-detail">
      {image ? <button type="button" className={'btn-bare ' + styles.illustration} aria-haspopup="dialog"
        data-kind={image.kind} data-reference-detail={image.filename} aria-label={(reveal ? words.reveal + ' · ' + words.spoilers : words.enlarge) + ' · ' + part.title}
        onClick={() => open({ position })}>
        <Thumbnail key={image.full} image={{ ...image, thumb: image.full, alt: part.alt ?? image.alt }} />
        <span>{reveal ? words.reveal : words.enlarge} <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M2 6V2H6M10 2H14V6M14 10V14H10M6 14H2V10"/>
        </svg></span>
      </button> : <span role="status">{words.failed}</span>}
      <div key={selected} className={styles.description} aria-live="polite" aria-atomic="true">
        <strong>{part.title}</strong><span>{part.stage}</span><p>{part.lore}</p>
      </div>
    </div>
    <small>{words.source}</small>
  </>;
}

function ReferenceTray({ siteId, details, hot }: TrayProps) {
  const row = useReferenceFile<Scene>(siteId);
  const [open, setOpen] = useState<Open>();
  const scene = row.value && row.value.key === navisId && details?.selected === 'lantern' ?
    { ...row.value, images: [...row.value.images, lantern] } : row.value;
  const pair = scene?.images.slice(0, 2);
  return <>
    <aside data-terra-references={siteId} aria-label={words.art} className={details ? styles.inspector : styles.tray} lang="en"
      onClickCapture={event => {
        // WebKit does not normally focus a button activated by pointer.
        if (event.target instanceof Element) event.target.closest('button')?.focus({ preventScroll: true });
      }}>
      {!scene ? <Status {...row} /> : details ? <DetailTray details={details} hot={hot} scene={scene} open={setOpen} /> : <>
        <div className={styles.panelHead}>
          <span>{words.art}</span>
          <button type="button" className="btn-bare" aria-haspopup="dialog" onClick={() => setOpen({ position: 0, browsing: true })}>
            {words.browse}<Chevron />
          </button>
        </div>
        <div className={styles.pair}>
          {pair?.map((image, position) => <button type="button" className="btn-bare" key={image.full}
            data-kind={image.kind} aria-label={words.enlarge + ' ' + image.alt} aria-haspopup="dialog"
            title={image.credit + ' · ' + image.filename} onClick={() => setOpen({ position })}>
            <Thumbnail image={image} />
          </button>)}
        </div>
        <div className={styles.summary}>
          <strong>{scene.name}</strong><p>{scene.caption}</p>
          <small>{words.source}</small>
        </div>
        <button type="button" className={'btn-bare ' + styles.compact} aria-haspopup="dialog"
          aria-label={words.art + ' · ' + scene.name} onClick={() => setOpen({ position: 0 })}>
          {pair?.map(image => <span key={image.full}><Thumbnail image={image} /></span>)}
          <b>{words.art}</b>
        </button>
      </>}
    </aside>
    {open && scene && <ReferenceDialog initial={scene} open={open} close={() => setOpen(undefined)} />}
  </>;
}

/** This private review has no online catalogue or fallback to an external art host. */
export function TerraReferences({ siteId, details, hot }: TrayProps) {
  if (LOCAL_STORY && !canShowTerraReview() || !Object.hasOwn(TERRA_LANDMARKS, siteId)) return null;
  return <ReferenceTray key={siteId} siteId={siteId} details={details} hot={hot} />;
}

function ReferenceDialog({ initial, open, close }: { initial: Scene; open: Open; close: () => void }) {
  const [key, select] = useState(initial.key);
  const [position, show] = useState(open.position);
  const [browsing, browse] = useState(!!open.browsing);
  const [query, search] = useState('');
  const closeButton = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const shortcuts = useRef<ViewerKeys>(null);
  const row = useReferenceFile<Scene>(key, initial.key === key ? initial : undefined);
  const scene = row.value;
  const pick = (entry: Entry) => {
    if (entry.key !== key) { show(0); select(entry.key); }
    browse(false);
    closeButton.current?.focus({ preventScroll: true });
  };
  return <ModalDialog ariaLabel={words.gallery} onClose={close} initialFocusRef={browsing ? searchField : closeButton}
    className={styles.box} overlayClassName={styles.backdrop}>
    <div className={styles.gallery} data-reference-gallery={key} lang="en" onKeyDown={event => {
      if (event.key === 'Escape') event.stopPropagation();
      else shortcuts.current?.(event);
    }}>
      <div className={styles.heading}>
        <h2 className="entity-title entity-title-name">{browsing ? words.gallery : scene?.title ?? words.art}</h2>
        <button type="button" className="ghost" aria-pressed={browsing} onClick={() => browse(!browsing)}>
          {browsing ? words.return : words.browse}
        </button>
        <XButton label={words.close} ref={closeButton} onClick={close} />
      </div>
      {browsing ? <StoryIndex current={key} query={query} search={search} pick={pick} field={searchField} /> :
        scene ? <Viewer key={key} scene={scene} position={position} show={show} shortcuts={shortcuts} /> : <Status {...row} />}
    </div>
  </ModalDialog>;
}

function StoryIndex({ current, query, search, pick, field }: {
  current: string; query: string; search: (value: string) => void; pick: (entry: Entry) => void;
  field: React.RefObject<HTMLInputElement | null>;
}) {
  const list = useReferenceFile<Contents>('index');
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, [field]);
  const tokens = terraSearchKey(query).split(' ').filter(Boolean);
  const matches = list.value?.index.filter(row => {
    const label = ' ' + terraSearchKey([row.title, row.name, row.region, row.terms].join(' '));
    return tokens.every(token => label.includes(' ' + token));
  });
  return <div className={styles.index}>
    <div className={styles.filter}>
      <SearchInput value={query} label={words.search} placeholder={words.search} onChange={search} inputRef={field}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && matches?.[0]) { event.preventDefault(); pick(matches[0]); }
        }} />
      <span>{words.note}</span>
    </div>
    {!matches ? <Status {...list} /> : !matches.length ? <div className={styles.status} role="status">{words.none}</div> :
      <div className={styles.results} key={query}>{matches.map(item =>
        <button type="button" key={item.key} data-reference-story={item.key} aria-current={item.key === current || undefined}
          className="btn-bare" onClick={() => pick(item)}>
          <b>{item.title}</b><span>{item.name} · {item.region}</span>
        </button>)}</div>}
  </div>;
}

function Viewer({ scene, position, show, shortcuts }: {
  scene: Scene; position: number; show: (position: number) => void; shortcuts: React.RefObject<ViewerKeys | null>;
}) {
  const { images } = scene, image = images[position], count = images.length;
  const paired = position === 2 ? 0 : 2;
  const [failed, setFailed] = useState<string>();
  const [attempt, retry] = useState(0);
  const [ready, setReady] = useState<string>();
  const { viewport, view, zoom, reset, handlers } = useImageViewport(image.width, image.height);
  const strip = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const pick = (index: number) => {
    reset();
    setFailed(undefined);
    show((index + count) % count);
  };
  useEffect(() => {
    const rail = strip.current;
    const active = rail?.children[position] as HTMLButtonElement | undefined;
    if (rail && active) {
      rail.scrollLeft = active.offsetLeft - (rail.clientWidth - active.clientWidth) / 2;
      if (rail.contains(document.activeElement)) active.focus({ preventScroll: true });
    }
  }, [position]);
  // Keep shortcuts inside the open gallery, including when the heading has focus.
  useImperativeHandle(shortcuts, () => (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      pick(position + (event.key === 'ArrowLeft' ? -1 : 1));
    } else if (['+', '=', '-', 'Home', '0'].includes(event.key)) handlers.onKeyDown(event);
  });
  return <div className={styles.viewer} onClickCapture={event => {
    if (event.target instanceof Element) event.target.closest('button')?.focus({ preventScroll: true });
  }}>
    <div className={styles.art}>
      <div className={styles.stage}>
        <div className={'image-viewport ' + styles.viewport} data-reference-main={image.filename}
          ref={viewport} role="group" tabIndex={0} aria-label={words.art} aria-describedby="terra-art-help"
          data-kind={image.kind} data-zoom={view.scale} {...handlers} onKeyDown={event => {
            if (view.scale === 1 && ['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            handlers.onKeyDown(event);
          }}
          onTouchStart={event => {
            const point = event.touches[0];
            swipe.current = event.touches.length === 1 && view.scale === 1 ? { x: point.clientX, y: point.clientY } : null;
          }}
          onTouchCancel={() => { swipe.current = null; }}
          onTouchEnd={event => {
            const start = swipe.current;
            swipe.current = null;
            if (!start || event.touches.length || view.scale > 1) return;
            const end = event.changedTouches[0];
            const step = horizontalSwipe(end.clientX - start.x, end.clientY - start.y);
            if (step) pick(position + step);
          }}>
          {failed !== image.full && <ContentImg key={image.full + attempt} alreadyPinned eager src={imageUrl(image.full)}
            width={image.width} height={image.height} draggable={false} alt={image.alt}
            style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')' }}
            onLoad={() => setReady(image.full)} onError={() => setFailed(image.full)} />}
        </div>
        {failed === image.full || ready !== image.full ? <Status failed={failed === image.full}
          retry={() => { setFailed(undefined); retry(n => n + 1); }} /> : null}
      </div>
      <div className={styles.controls}>
        <button type="button" className="ghost btn-icon" aria-label={words.previous} onClick={() => pick(position - 1)}><Chevron back /></button>
        <span aria-live="polite">{position + 1} / {count}</span>
        <button type="button" className="ghost btn-icon" aria-label={words.next} onClick={() => pick(position + 1)}><Chevron /></button>
        <button type="button" className="ghost btn-icon" aria-label={words.zoomOut} disabled={view.scale <= 1} onClick={() => zoom(view.scale / 1.5)}>−</button>
        <button type="button" className="ghost" aria-label={words.fit} onClick={reset}>{Math.round(view.scale * 100)}%</button>
        <button type="button" className="ghost btn-icon" aria-label={words.zoomIn} disabled={view.scale >= 5} onClick={() => zoom(view.scale * 1.5)}>+</button>
      </div>
      <div className={styles.credit} aria-live="polite">
        <b>{image.credit}</b><span>{image.kind} · {image.filename}</span>
      </div>
      <div ref={strip} className={'sidescroll ' + styles.rail} role="group" aria-label={words.art}>
        {images.map((item, i) => <button type="button" key={item.full} data-kind={item.kind}
          className="btn-bare" tabIndex={i === position ? 0 : -1} aria-current={i === position || undefined}
          title={item.credit + ' · ' + item.filename} onClick={() => pick(i)}>
          <Thumbnail image={item} />
        </button>)}
      </div>
      <span id="terra-art-help" className="visually-hidden">{words.help}</span>
    </div>
    <div className={styles.comparison} tabIndex={0} role="region" aria-label={words.model}>
      <button type="button" className="btn-bare" data-kind={images[paired].kind}
        onClick={() => pick(paired)} title={words.enlarge + ' ' + images[paired].alt}>
        <Thumbnail key={images[paired].full} image={images[paired]} />
      </button>
      <div>
        <span>{scene.region}{scene.context && ' · ' + scene.context}</span>
        <h3 className="entity-title entity-title-name">{scene.name}</h3>
        <p>{scene.caption}</p>
        <small>{words.source}</small>
      </div>
    </div>
  </div>;
}
