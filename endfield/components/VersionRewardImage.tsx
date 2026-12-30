import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useImageViewport } from '@/lib/ui/useImageViewport';
import { useGameArt } from './GameArt';
import type { drawVersionRewardImage } from '../lib/versionRewardImage';
import styles from './VersionRewardImage.module.css';

type Input = Parameters<typeof drawVersionRewardImage>[0];
type Picture = Awaited<ReturnType<typeof drawVersionRewardImage>> & { src: string };
const IMAGE_HASH = '#rewards/image';
const text = {
  open: 'Share image', title: (version: string) => `Version ${version} rewards`,
  preview: 'Rewards preview', loading: 'Preparing image…', failed: 'Couldn’t create the image.', retry: 'Try again',
  zoom: 'Image zoom', out: 'Zoom out', in: 'Zoom in', fit: 'Fit',
  help: 'Scroll or pinch to zoom. Drag or use arrow keys to move.',
  copy: 'Copy image', save: 'Save image', copied: 'Image copied', saved: 'Download started',
  copyFailed: 'Can’t copy. Try Save image.', saveFailed: 'Download failed. Try Copy image.',
};

function ImageTools({ input }: { input: Input }) {
  const resolve = useGameArt();
  // The guide clock refreshes every minute. Keep this drawing and its zoom until
  // a claim expires or another visible value changes (the key below).
  const [job] = useState({ input, resolve });
  const [image, setImage] = useState<Picture | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [note, setNote] = useState('');
  const { viewport, view, zoom, reset, handlers } = useImageViewport(image?.width ?? 1, image?.height ?? 1);
  const filename = `Endfield ${input.version} rewards.png`;
  useEffect(() => {
    let cancelled = false;
    let src: string | undefined;
    setFailed(false);
    void (async () => {
      try {
        const { drawVersionRewardImage } = await import('../lib/versionRewardImage');
        if (cancelled) return;
        const result = await drawVersionRewardImage(job.input, job.resolve);
        if (cancelled) return;
        src = URL.createObjectURL(result.blob);
        setImage({ ...result, src });
      } catch { if (!cancelled) setFailed(true); }
    })();
    return () => { cancelled = true; if (src) URL.revokeObjectURL(src); };
  }, [job, attempt]);

  async function copyImage() {
    if (!image) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image.blob })]);
      setNote(text.copied);
    } catch { setNote(text.copyFailed); }
  }
  function save() {
    if (!image) return;
    try { downloadBlob(image.blob, filename); setNote(text.saved); }
    catch { setNote(text.saveFailed); }
  }

  return <>
    <div ref={viewport} className={`${styles.preview} image-viewport`} role="group" aria-label={text.preview}
      aria-describedby="reward-image-help" aria-busy={!image && !failed} tabIndex={0} data-zoom={view.scale}
      style={{ aspectRatio: image ? `${image.width} / ${image.height}` : '1.1' }} {...(image ? handlers : {})}>
      {image ? <ContentImg eager src={image.src} alt={`${input.title} rewards`} width={image.width} height={image.height}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }} draggable={false} />
        : failed ? <div><p role="alert">{text.failed}</p><button className="btn btn-sm" type="button" onClick={() => setAttempt(n => n + 1)}>{text.retry}</button></div>
          : <p className="hint" role="status">{text.loading}</p>}
    </div>
    <div className={styles.controls}>
      <div role="group" aria-label={text.zoom} className={styles.zoom}>
        <button type="button" className="btn btn-icon" aria-label={text.out} disabled={!image || view.scale <= 1} onClick={() => zoom(view.scale / 1.5)}>−</button>
        <output>{Math.round(view.scale * 100)}%</output>
        <button type="button" className="btn btn-icon" aria-label={text.in} disabled={!image || view.scale >= 5} onClick={() => zoom(view.scale * 1.5)}>+</button>
        <button type="button" className="btn btn-sm" disabled={!image} onClick={reset}>{text.fit}</button>
      </div>
      <span className="visually-hidden" id="reward-image-help">{text.help}</span>
      <div className={styles.actions}>
        <button type="button" className="btn btn-sm" disabled={!image} onClick={save}>{text.save}</button>
        <button type="button" className="btn primary btn-sm" disabled={!image} onClick={copyImage}>{text.copy}</button>
      </div>
      <div className={`hint ${styles.status}`} role="status">{note || text.help}</div>
    </div>
  </>;
}

export default function VersionRewardImage({ input }: { input: Input }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { asPath } = useRouter();
  useEffect(() => {
    const follow = () => {
      const shared = window.location.hash === IMAGE_HASH;
      if (shared) {
        button.current?.closest('section')?.scrollIntoView({ block: 'start', behavior: 'instant' });
        button.current?.focus({ preventScroll: true });
      }
      setOpen(shared);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [asPath]);

  function show(value: boolean) {
    window.history.replaceState(window.history.state, '', value ? IMAGE_HASH : '#gifts');
    setOpen(value);
  }

  return <>
    <button ref={button} className="ghost btn-sm" type="button" aria-haspopup="dialog" onClick={() => show(true)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 16V3m-5 5 5-5 5 5M4 13v8h16v-8" />
      </svg>
      {text.open}
    </button>
    {open && <ImportDialog title={text.title(input.version)} className={`account-dialog-fit ${styles.dialog}`} onClose={() => show(false)}>
      <ImageTools key={JSON.stringify(input)} input={input} />
    </ImportDialog>}
  </>;
}
