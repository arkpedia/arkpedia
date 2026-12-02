import type { HTMLAttributes } from 'react';
import { ApplicationArt, ApplicationImage, ContentImg, type ApplicationAsset } from '@/components/content/ContentImage';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import gameArt from '@/config/ccb-art.json';

/*
 * Contingency Contract interface art from the game, published in arkpedia-image-assets
 * under content-art/contingency-contract/ (its sync keeps Global ahead of CN).
 */
const ROOT = 'content-art/contingency-contract';
const asset = (folder: string, id: string): ApplicationAsset => ({ repository: 'arkpedia-image-assets', revision: gameArt.revision, path: `${ROOT}/${folder}/${id}.webp` });

/** A one-colour game glyph (contract icon or region logo), painted in the surrounding ink. */
export function CcbGlyph({ kind, id, className, ...props }: HTMLAttributes<HTMLSpanElement> & { kind: 'runeicon' | 'stagelogo'; id: string }) {
  return <ApplicationArt {...props} asset={asset(kind, id)} className={`mode-mark${className ? ` ${className}` : ''}`} aria-hidden="true" />;
}

/** The soft-edged area picture the game shows behind a battlefield (256x183 in the game files). */
export function CcbArea({ id, className }: { id: string; className?: string }) {
  return <ApplicationImage asset={asset('mapareabg', id)} alt="" width={512} height={366} className={className} priority />;
}

/** An archived battlefield capture carried by the CCB feature's immutable media pin. */
export function CcbMapImage({ path, alt, className, onError }: { path: string; alt: string; className?: string; onError: () => void }) {
  const src = `https://raw.githubusercontent.com/arkpedia/${gameArt.repository}/${gameArt.fullStagePreviewRevision}/${encodeAssetPath(path)}`;
  return <ContentImg src={src} alreadyPinned alt={alt} width={1280} height={720} className={className} onError={onError} />;
}

/** A season's shop banner, for seasons the content release has no wide banner for. */
export function CcbSeasonBanner({ id }: { id: string }) {
  return <ApplicationImage asset={asset('shopseasonback', id)} alt="" width={160} height={90} />;
}

/* Holographic Combat Matrix art, in the same folder tree. The asset files are lowercase; the game's ids are not. */
const lower = (id: string) => id.toLowerCase();

/** An indicator's glyph. The fixed base indicator's own id (r_base) has no picture in the game files: the game's fixed-indicator mark stands in. */
export function MatrixGlyph({ id, className }: { id: string; className?: string }) {
  return <CcbGlyph kind="runeicon" id={lower(id) === 'r_base' ? 'fixed_rune_icon' : lower(id)} className={className} />;
}

/** A Matrix stage card's picture (460x200) or a batch card's (288x540), drawn behind the card's text. */
export function MatrixPicture({ id, tall, className }: { id: string; tall?: boolean; className?: string }) {
  return <ApplicationImage asset={asset('recalrune', lower(id))} alt="" width={tall ? 288 : 460} height={tall ? 540 : 200} className={className} />;
}
