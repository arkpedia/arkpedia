import { useEffect, useState } from 'react';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { useContentUrl } from '@/lib/content/context';
import { SaidError } from '@/lib/i18n/said';

// Guest choice only. Signed-in pictures belong to the account profile, outside
// replaceable cloud saves so older clients cannot erase them.
export const PROFILE_AVATAR_KEY = 'arkpedia:profile-avatar-v1';
const EVENT = 'arkpedia:profile-avatar';
/** The icons a reader may choose, and each base-skill icon's facility: data/profile-avatars.json, served as public/profile-avatars.json,
 *  which arkpedia-data's import builds nightly from the published art (its
 *  importer/scripts/build/build-profile-avatars.mjs). */
export type AvatarCatalogue = { icons: string[]; facilities: Record<string, string> };
export const AVATAR_CATALOGUE = '/profile-avatars.json';
/** Why a picture could not be chosen, by kind (the account page words each: components/account). */
export type AvatarKind = 'avatar.catalogueFailed' | 'avatar.catalogueUnavailable' | 'avatar.notInCatalogue';
/** Thrown with one of the kinds above; its text stays the English. */
export class AvatarError extends SaidError<AvatarKind> {}

const pending = new Map<string, Promise<AvatarCatalogue>>();
/** The live release's catalogue (`url` from useContentUrl), cached by release. A new deployment
 *  may precede the first content release that publishes the file: then the deployed copy. */
export function avatarCatalogue(url: string): Promise<AvatarCatalogue> {
  const cached = pending.get(url);
  if (cached) return cached;
  const request = (async () => {
    let response = await fetchAsset(url);
    if (response.status === 404 && url !== AVATAR_CATALOGUE) response = await fetchAsset(AVATAR_CATALOGUE);
    if (!response.ok) throw new AvatarError('avatar.catalogueFailed', 'The icon catalogue could not be loaded.');
    const data = await response.json();
    if (data?.version !== 1 || !Array.isArray(data.icons) || !data.icons.length || data.icons.some((id: unknown) => typeof id !== 'string')
      || !data.facilities || typeof data.facilities !== 'object' || Object.values(data.facilities).some(value => typeof value !== 'string')) {
      throw new AvatarError('avatar.catalogueUnavailable', 'The icon catalogue is unavailable.');
    }
    return { icons: data.icons, facilities: data.facilities } as AvatarCatalogue;
  })();
  pending.set(url, request);
  request.catch(() => pending.delete(url));
  return request;
}
export async function saveProfileAvatar(id: string | null, catalogueUrl: string): Promise<void> {
  if (id !== null && !(await avatarCatalogue(catalogueUrl)).icons.includes(id)) throw new AvatarError('avatar.notInCatalogue', 'Choose an icon from the catalogue.');
  if (id === null) localStorage.removeItem(PROFILE_AVATAR_KEY);
  else localStorage.setItem(PROFILE_AVATAR_KEY, id);
  window.dispatchEvent(new Event(EVENT));
}
export function useProfileAvatar(): string | null {
  const sync = useCloudSync();
  const owner = sync.remote?.user.id;
  const accountAvatar = sync.remote?.profile?.avatarId ?? null;
  const identity = owner ? `account:${owner}:${accountAvatar ?? ''}` : sync.status === 'loading' ? 'loading' : 'guest';
  const [avatar, setAvatar] = useState<{ identity: string; id: string | null } | null>(null);
  const catalogueUrl = useContentUrl()(AVATAR_CATALOGUE);
  useEffect(() => {
    let generation = 0;
    const read = async () => {
      const version = ++generation;
      let id: string | null = null;
      try { id = owner ? accountAvatar : sync.status === 'loading' ? null : localStorage.getItem(PROFILE_AVATAR_KEY); } catch { /* Storage can be disabled. */ }
      // Never turn a storage value into a URL before exact catalogue validation.
      let allowed = false;
      try { allowed = !!id && id.length < 512 && (await avatarCatalogue(catalogueUrl)).icons.includes(id); } catch { /* Render the safe default if the catalogue is unavailable. */ }
      if (version === generation) setAvatar({ identity, id: allowed ? id : null });
    };
    void read();
    window.addEventListener(EVENT, read);
    window.addEventListener('storage', read);
    return () => { generation++; window.removeEventListener(EVENT, read); window.removeEventListener('storage', read); };
  }, [catalogueUrl, owner, accountAvatar, sync.status, identity]);
  return avatar?.identity === identity ? avatar.id : null;
}
