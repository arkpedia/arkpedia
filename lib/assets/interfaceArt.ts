import pin from '@/config/interface-art.json';
import { assetUrl, encodeAssetPath } from './assetUrl';

/** The page's game records may predate artwork that ships with the UI. */
export function interfaceArt(path: string) {
  return assetUrl(pin.repository, pin.revision, encodeAssetPath(path));
}
