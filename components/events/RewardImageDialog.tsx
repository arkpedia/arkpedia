import { useEffect, useState, type CSSProperties } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import { useContentUrl } from '@/lib/content/context';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { EventWelfareOperator } from '@/lib/pulls/freeRewards';
import { rewardSkin } from '@/lib/events/rewardArtwork';
import type { RewardSummary } from '@/lib/events/rewardSummary';
import type { Skin } from '@/lib/skins/skinTypes';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useImageViewport } from '@/lib/ui/useImageViewport';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';

export default function RewardImageDialog({ title, summary, artwork, rewardNote, skins, welfare, onClose }: {
  title: string; summary: RewardSummary; artwork?: string | null; rewardNote?: string | null;
  skins: Skin[]; welfare: EventWelfareOperator[]; onClose: () => void;
}) {
  const resolve = useContentUrl();
  const [image, setImage] = useState<{ blob: Blob; src: string; width: number; height: number } | null>(null);
  const { viewport, view, zoom, reset, handlers } = useImageViewport(image?.width ?? 1, image?.height ?? 1);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(EVENT_TEXT);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let src: string | undefined;
    setImage(null);
    setFailed(false);
    void (async () => {
      try {
        const { drawRewardSummary } = await import('@/lib/events/rewardSummaryImage');
        const enriched = { ...summary, rows: summary.rows.map(row => row.label !== 'Outfits' ? row : { ...row, items: row.items.map(item => {
          const skin = rewardSkin(item.name, skins, item.iconPath);
          return skin?.image ? { ...item, artwork: skin.image } : item;
        }) }) };
        const { blob, width, height } = await drawRewardSummary({ title, summary: enriched, welfare: welfare.map(op => {
          const iconPath = getOperatorIconPath(op);
          return { name: officialNames.operatorName(op.name), iconPath, artwork: iconPath.replace('-star-icons/', '-star-skins/') };
        }), artwork: artwork ? resolve(artwork) : null, rewardNote, resolve });
        if (cancelled) return;
        src = URL.createObjectURL(blob);
        setImage({ blob, src, width, height });
      } catch { if (!cancelled) setFailed(true); }
    })();
    return () => { cancelled = true; if (src) URL.revokeObjectURL(src); };
  }, [title, summary, artwork, rewardNote, skins, welfare, resolve, attempt, officialNames]);

  async function copyImage() {
    if (!image) return;
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('unavailable');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image.blob })]);
      setNote(text('image.copied'));
    } catch { setNote(text('image.copyUnavailable')); }
  }

  return <ImportDialog title={text('image.title', { event: title })} className="reward-image-dialog account-dialog-fit" onClose={onClose}>
    <div className="reward-image-content">
    <div ref={viewport} className="reward-image-preview image-viewport" role="group" aria-label={text('image.viewer')} aria-describedby="reward-image-help" tabIndex={0} {...handlers} data-zoom={view.scale} aria-busy={!image && !failed} style={image ? { '--reward-image-ratio': `${image.width} / ${image.height}` } as CSSProperties : undefined}>
      {image ? <ContentImg src={image.src} alt={text('image.alt', { event: title })} width={image.width} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }} draggable={false} />
        : failed ? <div><p role="alert">{text('image.failed')}</p><button type="button" className="btn" onClick={() => setAttempt(value => value + 1)}>{text('image.retry')}</button></div>
          : <p className="hint" role="status">{text('image.preparing')}</p>}
    </div>
    <div className="reward-image-footer">
      <div className="reward-image-zoom" role="group" aria-label={text('image.zoom')}>
        <button type="button" className="btn btn-sm" aria-label={text('image.zoomOut')} disabled={!image || view.scale <= 1} onClick={() => zoom(view.scale / 1.5)}>−</button>
        <output aria-live="polite">{Math.round(view.scale * 100)}%</output>
        <button type="button" className="btn btn-sm" aria-label={text('image.zoomIn')} disabled={!image || view.scale >= 5} onClick={() => zoom(view.scale * 1.5)}>+</button>
        <button type="button" className="btn btn-sm" disabled={!image} onClick={reset}>{text('image.fit')}</button>
      </div>
      <p className="hint" id="reward-image-help">{text('image.help')}</p>
      {note && <p className="hint" role="status">{note}</p>}
      <div className="reward-image-actions">
        <button type="button" className="btn" disabled={!image} onClick={() => void copyImage()}>{text('image.copy')}</button>
        <button type="button" className="btn primary" disabled={!image} onClick={() => {
          if (image) downloadBlob(image.blob, `${title.replace(/[\\/:*?"<>|]/g, '')} rewards.png`);
        }}>{text('image.save')}</button>
      </div>
    </div>
    </div>
  </ImportDialog>;
}
