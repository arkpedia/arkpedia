import { useEffect, useState } from 'react';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import type { MaterialGraphic } from '../lib/materialImage';
import { useGameArt } from './GameArt';
import styles from './MaterialExport.module.css';

const text = {
  copy: 'Copy image', save: 'Save image', busy: 'Preparing…', copied: 'Copied', saved: 'Saved',
  unavailable: 'Couldn’t copy the image. Try Save image instead.',
  failed: 'Couldn’t create the image. Try again.',
};

type Action = 'copy' | 'save';
export default function MaterialExport({ disabled, ...plan }: MaterialGraphic & { disabled?: boolean }) {
  const url = useGameArt();
  const [busy, setBusy] = useState<Action | null>(null);
  const [message, say] = useState('');
  const [done, finish] = useState<Action | null>(null);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => finish(null), 2000);
    return () => window.clearTimeout(timer);
  }, [done]);

  async function run(action: Action) {
    if (busy) return;
    say('');
    setBusy(action);
    finish(null);
    const render = () => import('../lib/materialImage').then(({ materialImage }) => materialImage(plan, url));
    try {
      if (action === 'copy') {
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') { say(text.unavailable); return; }
        // Safari requires the write call inside the click, before fetching the splash.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': render() })]);
      } else {
        downloadBlob(await render(), `Arkpedia-${plan.operator.name}-materials-${plan.mode}.png`);
      }
      finish(action);
    } catch {
      say(action === 'copy' ? text.unavailable : text.failed);
    } finally { setBusy(null); }
  }

  return <div className={styles.actions}>
    {(['copy', 'save'] as const).map(action => (
      <button key={action} aria-label={text[action]} type="button" className="ghost btn-sm" disabled={disabled || !!busy} onClick={() => run(action)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d={action === 'copy' ? 'M8 8H21V21H8ZM4 16H3V3H16V4' : 'M12 3V15M6 9L12 15L18 9M3 16V21H21V16'} />
        </svg>
        <span aria-live="polite">{busy === action ? text.busy : done === action ? action === 'copy' ? text.copied : text.saved : text[action]}</span>
      </button>
    ))}
    {message && <small role="alert">{message}</small>}
  </div>;
}
