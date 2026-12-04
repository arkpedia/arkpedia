import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';

export const PAYLOAD_GZ_PREFIX = 'gz:';
export const PAYLOAD_COMPRESS_MIN_BYTES = 256;

const BASE64_CHUNK_BYTES = 0x8000;

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK_BYTES));
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Compress JSON payloads with gzip when smaller, keeping short strings as plain text. */
export function compressStoredJson(json: string): string {
  if (json.length < PAYLOAD_COMPRESS_MIN_BYTES) return json;
  const encoded = PAYLOAD_GZ_PREFIX + toBase64(gzipSync(strToU8(json), { level: 6 }));
  return encoded.length < json.length ? encoded : json;
}

/** Decode either a `gz:`-prefixed gzip payload or a legacy raw JSON payload. */
export function decompressStoredJson(stored: string): string {
  if (!stored.startsWith(PAYLOAD_GZ_PREFIX)) return stored;
  return strFromU8(gunzipSync(fromBase64(stored.slice(PAYLOAD_GZ_PREFIX.length))));
}

/** Extract the serialized `musicFavorites` JSON array for direct SQL aggregation, or `null` if absent. */
export function musicFavoritesJson(data: Record<string, unknown>): string | null {
  return Array.isArray(data.musicFavorites) ? JSON.stringify(data.musicFavorites) : null;
}

function plainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function charIdFromSkinId(skinId: unknown): string | null {
  if (typeof skinId !== 'string') return null;
  const at = skinId.indexOf('@');
  if (at >= 0) return skinId.slice(0, at);
  const hash = skinId.indexOf('#');
  if (hash >= 0) return skinId.slice(0, hash);
  return skinId;
}

/** Compute the exact `auto_deploy_summary.units` JSON matching migration 0015's SQLite triggers. */
export function summarizeReplayUnits(payloadJson: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    return '[]';
  }
  if (!plainObject(parsed) || !plainObject(parsed.journal)) return '[]';
  const { journal } = parsed;
  const inSquad = new Set<string>();
  const squadSkill = new Map<string, number>();
  const allIds = new Set<string>();

  if (Array.isArray(journal.squad)) {
    for (const item of journal.squad) {
      if (!plainObject(item)) continue;
      const charId = typeof item.charId === 'string'
        ? item.charId
        : item.charId == null
          ? charIdFromSkinId(item.skinId)
          : null;
      if (typeof charId !== 'string' || !charId.startsWith('char_') || charId.length > 100) continue;
      inSquad.add(charId);
      allIds.add(charId);
      if (typeof item.skillIndex === 'number' && Number.isFinite(item.skillIndex) && item.skillIndex >= 0 && item.skillIndex <= 2) {
        const prev = squadSkill.get(charId);
        if (prev === undefined || item.skillIndex > prev) squadSkill.set(charId, item.skillIndex);
      }
    }
  }

  const deployments = new Map<string, number>();
  const activations = new Map<string, number>();
  if (Array.isArray(journal.logs)) {
    for (const item of journal.logs) {
      if (!plainObject(item)) continue;
      const charId = plainObject(item.signiture) && typeof item.signiture.charId === 'string'
        ? item.signiture.charId
        : null;
      if (typeof charId !== 'string' || !charId.startsWith('char_') || charId.length > 100) continue;
      allIds.add(charId);
      if (item.op === 0) deployments.set(charId, (deployments.get(charId) ?? 0) + 1);
      else if (item.op === 2) activations.set(charId, (activations.get(charId) ?? 0) + 1);
    }
  }

  const bounded = [...allIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).slice(0, 64);
  return JSON.stringify(bounded.map(charId => {
    const dep = deployments.get(charId) ?? 0;
    const act = activations.get(charId) ?? 0;
    return {
      charId,
      skill: squadSkill.get(charId) ?? null,
      squad: inSquad.has(charId) ? 1 : 0,
      deployed: dep > 0 ? 1 : 0,
      deployments: dep,
      activations: act,
    };
  }));
}
