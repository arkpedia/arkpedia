import { useState, type ReactNode } from 'react';
import Image from '@/components/content/ContentImage';
import dormScenes from '@/config/dorm-scenes.json';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';

// During local asset review, public/.cache/dorm-scenes points at the extracted archive.
const baseUrl = process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_DORM_SCENES === '1'
  ? '/.cache/' : dormScenes.baseUrl;

export function dormSceneBase(themeId?: string | null) {
  return themeId && dormScenes.themes.includes(themeId) ? `${baseUrl}dorm-scenes/${encodeURIComponent(themeId)}` : null;
}

/** SSR, loading, and WebGL fallback share a full-room still when one is available.
 * The shop thumbnail alone should never be stretched to fill a whole room. */
export function DormBackdrop({ themeId, imagePath, title, standalone = false }: {
  standalone?: boolean;
  themeId?: string | null;
  imagePath?: string | null;
  title: string;
}) {
  const text = useSiteText(EVENT_TEXT);
  const [failed, setFailed] = useState<string[]>([]);
  const base = dormSceneBase(themeId);
  const still = base && themeId && dormScenes.stillPreviews.includes(themeId) ? `${base}/preview.webp` : null;
  const src = still && !failed.includes(still) ? still : imagePath;
  if (!src || failed.includes(src)) return standalone ? null : <div className="event-dorm-backdrop-fallback" aria-hidden="true" />;
  const alt = src === still ? title : text('dorm.shopArt', { title });
  const onError = () => setFailed(prev => [...prev, src]);
  if (standalone && src !== still) {
    return <div className="event-furniture-overview">
      <Image className="event-furniture-art" src={src} width={226} height={169} alt={alt} onError={onError} />
    </div>;
  }
  const image = (
    <Image className="event-dorm-backdrop" src={src} fill sizes="(max-width: 1200px) 100vw, 1200px"
      alt={alt}
      style={{ objectFit: src === still ? 'contain' : 'scale-down' }}
      onError={onError}
    />
  );
  return standalone ? <div className="event-dorm-preview"><div className="event-dorm-stage">{image}</div></div> : image;
}

/**
 * The dorm preview's box: its toolbar row and a stage of the room's size. It stands in while
 * the preview or the 3D room loads its code, because next/dynamic draws nothing meanwhile and
 * the page below the room then moved ~490px under the reader (and the reward tabs with it).
 */
export default function DormPreviewBox({ children }: { children?: ReactNode }) {
  return (
    <div className="event-dorm-preview" aria-hidden={children ? undefined : true}>
      <div className="event-dorm-toolbar" />
      <div className="event-dorm-stage event-dorm-stage-3d">{children}</div>
    </div>
  );
}
