import type { NextApiRequest, NextApiResponse } from 'next';
import { musicSessionRequest } from '@/lib/music/musicSessionRequest';
import { isOverlayKey } from '@/lib/music/overlayProtocol';
import { parseMusicGames } from '@/lib/music/songFilter';
import { STANDALONE_MAX_TRACKS } from '@/lib/music/standaloneProtocol';
import { standaloneRequest } from '@/lib/music/standaloneStore';
import { isStoredTrackId } from '@/lib/music/trackId';

export const config = { api: { bodyParser: { sizeLimit: '40kb' } } };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function number(value: unknown, max: number): value is number {
  return typeof value === 'number' && value >= 0 && value <= max;
}

function index(value: unknown, max = Number.MAX_SAFE_INTEGER): value is number {
  return number(value, max) && Number.isInteger(value);
}

function repeat(value: unknown) {
  return value === 'off' || value === 'one' || value === 'all';
}

function options(value: Record<string, unknown>, fields: number) {
  if ('games' in value && !parseMusicGames(value.games)) return false;
  return Object.keys(value).length === fields + ('games' in value ? 1 : 0) &&
    number(value.volume, 100) && typeof value.streamSafe === 'boolean' &&
    typeof value.shuffle === 'boolean' && repeat(value.repeat);
}

function settings(value: unknown) {
  return record(value) && options(value, 5) &&
    Array.isArray(value.tracks) && value.tracks.length > 0 && value.tracks.length <= STANDALONE_MAX_TRACKS &&
    value.tracks.every(isStoredTrackId);
}

function state(value: unknown) {
  return record(value) && options(value, 11) &&
    (value.id === null || isStoredTrackId(value.id)) && typeof value.playing === 'boolean' &&
    index(value.length, STANDALONE_MAX_TRACKS) && index(value.index, value.length - 1) &&
    number(value.position, 86400) && number(value.duration, 86400) &&
    typeof value.status === 'string' && ['ready', 'playing', 'paused', 'blocked', 'loading', 'error', 'empty'].includes(value.status);
}

function command(value: unknown) {
  if (!record(value)) return false;
  const count = Object.keys(value).length;
  switch (value.type) {
    case 'play': case 'pause': case 'next': case 'previous': return count === 1;
    case 'volume': return count === 2 && number(value.value, 100);
    case 'seek': return count === 2 && number(value.value, 86400);
    case 'track': return count === 2 && index(value.value, STANDALONE_MAX_TRACKS - 1);
    case 'shuffle': case 'streamSafe': return count === 2 && typeof value.value === 'boolean';
    case 'repeat': return count === 2 && repeat(value.value);
    case 'games': return count === 2 && !!parseMusicGames(value.value);
    default: return false;
  }
}

function valid(body: unknown): boolean {
  if (!record(body)) return false;
  const count = Object.keys(body).length;
  switch (body.action) {
    case 'start': return count === 2 && settings(body.settings);
    case 'load': return count === 2 && isOverlayKey(body.source);
    case 'sync': return count === 5 && isOverlayKey(body.source) && isOverlayKey(body.lease) && index(body.ack) && state(body.state);
    case 'stop': return count === 2 && isOverlayKey(body.dock);
    case 'replace': return count === 3 && isOverlayKey(body.dock) && settings(body.settings);
    case 'command': return count === 4 && index(body.version) && isOverlayKey(body.dock) && command(body.command);
    case 'read': return isOverlayKey(body.dock) && typeof body.includeSettings === 'boolean' &&
      (body.version === undefined ? count === 3 : count === 4 && index(body.version));
    default: return false;
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  return musicSessionRequest(req, res, 'music-standalone', valid, async (db, now) => {
    const { status, body } = await standaloneRequest(db, req.body, now);
    if (body) res.status(status).json(body);
    else res.status(status).end();
  });
}
