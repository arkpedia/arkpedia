import { createHash, randomBytes } from 'node:crypto';
import type { D1Database } from '@cloudflare/workers-types';
import type { StandaloneAction, StandaloneCommand, StandaloneSettings, StandaloneState } from './standaloneProtocol';

export type StandaloneRequest =
  | { action: 'start'; settings: StandaloneSettings }
  | { action: 'replace'; dock: string; settings: StandaloneSettings }
  | { action: 'stop'; dock: string }
  | { action: 'read'; dock: string; includeSettings: boolean; version?: number }
  | { action: 'command'; dock: string; command: StandaloneAction; version: number }
  | { action: 'load'; source: string }
  | { action: 'sync'; source: string; lease: string; state: StandaloneState; ack: number };

type Session = {
  state: StandaloneState;
  version: number;
  lease: string | null;
  reload: boolean;
  seen: number;
  seq: number;
  ack: number;
  queue: (StandaloneCommand & { until: number })[];
};
type Row = {
  source_hash: string;
  dock_hash: string;
  revision: number;
  expires_at: number;
  session: string;
  settings?: string;
};
type Result = { status: number; body?: object };
const ok = (body: object = { ok: true }): Result => ({ status: 200, body });
const lifetime = 30 * 86400_000;
const token = () => randomBytes(32).toString('hex');
const hash = (key: string) => createHash('sha256').update(key).digest('hex');

const devKey = Symbol.for('arkpedia.standalone.dev.v1');
const scope = globalThis as typeof globalThis & { [devKey]?: Map<string, Row> };
const local: Map<string, Row> = process.env.NODE_ENV === 'development' ? (scope[devKey] ??= new Map()) : new Map();

function initial({ tracks, ...options }: StandaloneSettings): Session {
  return {
    state: { ...options, id: tracks[0], index: 0, length: tracks.length, position: 0, duration: 0, playing: false, status: 'ready' },
    version: 1, lease: null, reload: false, seen: 0, seq: 0, ack: 0, queue: [],
  };
}

async function create(db: D1Database | null, settings: StandaloneSettings, now: number) {
  const keys = { source: token(), dock: token() };
  const source = hash(keys.source), dock = hash(keys.dock);
  const session = JSON.stringify(initial(settings)), list = JSON.stringify(settings);
  if (db) {
    await db.batch([
      db.prepare('DELETE FROM music_standalone WHERE source_hash IN (SELECT source_hash FROM music_standalone WHERE expires_at <= ? LIMIT 16)').bind(now),
      db.prepare('INSERT INTO music_standalone (source_hash, dock_hash, session, expires_at) VALUES (?, ?, ?, ?)').bind(source, dock, session, now + lifetime),
      db.prepare('INSERT INTO music_standalone_queue (source_hash, settings) VALUES (?, ?)').bind(source, list),
    ]);
  } else {
    for (const [key, row] of local) if (row.expires_at <= now) local.delete(key);
    if (local.size >= 256) return { status: 429 };
    local.set(source, { source_hash: source, dock_hash: dock, revision: 0, session, settings: list, expires_at: now + lifetime });
  }
  return ok(keys);
}

// Source and dock can write concurrently. A failed revision check retries
// against the latest session instead of overwriting a command or revocation.
async function save(db: D1Database | null, row: Row, session: Session, settings: StandaloneSettings | null, now: number) {
  const data = JSON.stringify(session);
  if (row.session === data) return true;
  const expires = now + lifetime;
  if (db) {
    const update = db.prepare(`UPDATE music_standalone SET session = ?, expires_at = ?, revision = revision + 1
      WHERE source_hash = ? AND revision = ? RETURNING revision`).bind(data, expires, row.source_hash, row.revision);
    if (!settings) return !!await update.first();
    const [, changed] = await db.batch([
      db.prepare(`UPDATE music_standalone_queue SET settings = ? WHERE source_hash = ?
        AND EXISTS (SELECT 1 FROM music_standalone WHERE source_hash = ? AND revision = ?)`)
        .bind(JSON.stringify(settings), row.source_hash, row.source_hash, row.revision),
      update,
    ]);
    return changed.results.length > 0;
  }
  if (local.get(row.source_hash) !== row) return false;
  local.set(row.source_hash, { ...row, session: data, expires_at: expires, revision: row.revision + 1,
    settings: settings ? JSON.stringify(settings) : row.settings });
  return true;
}

function needsReport(session: Session, state: StandaloneState, now: number) {
  const old = session.state;
  const elapsed = now - session.seen;
  const expected = old.position + (old.playing ? elapsed / 1000 : 0);
  return elapsed >= 6000 || Math.abs(expected - state.position) > 1.5 ||
    old.id !== state.id || old.index !== state.index || old.playing !== state.playing ||
    old.status !== state.status || old.duration !== state.duration || old.volume !== state.volume ||
    old.repeat !== state.repeat || old.streamSafe !== state.streamSafe || old.shuffle !== state.shuffle ||
    old.games !== state.games;
}

function apply(req: Exclude<StandaloneRequest, { action: 'start' | 'stop' }>, session: Session, row: Row, now: number): Result {
  const ageMs = Math.max(0, now - session.seen);
  const online = !!session.lease && !session.reload && ageMs < 15_000;
  switch (req.action) {
    case 'read':
      return ok({ state: session.state, ack: session.ack, online, ageMs: session.seen ? ageMs : 0, version: session.version,
        settings: row.settings && (req.includeSettings || (req.version !== undefined && req.version !== session.version)) ? JSON.parse(row.settings) : undefined });
    case 'replace':
      Object.assign(session, initial(req.settings), { version: session.version + 1, lease: session.lease,
        reload: true, seq: session.seq, ack: session.seq });
      return ok();
    case 'load': {
      // A fresh source takes over. Resume the last reported transport state,
      // never replay clicks left pending by a previously open browser source.
      const lease = token();
      // Reject any click still in flight to the previous player. A replaced
      // queue already invalidated that generation, before loading this one.
      if (session.lease && !session.reload) session.version++;
      session.lease = hash(lease);
      session.seen = now;
      session.reload = false;
      session.queue = [];
      session.ack = session.seq;
      return ok({ lease, settings: JSON.parse(row.settings!), state: session.state, ack: session.ack });
    }
    case 'command': {
      if (!online || req.version !== session.version) return { status: 409 };
      if (req.command.type === 'track' && req.command.value >= session.state.length) return { status: 400 };
      session.queue = session.queue.filter(entry => entry.until > now);
      // Keep the final slider position without collapsing successive skips.
      if ('value' in req.command && session.queue.at(-1)?.action.type === req.command.type) session.queue.pop();
      if (session.queue.length >= 16) return { status: 429 };
      session.queue.push({ seq: ++session.seq, action: req.command, until: now + 10_000 });
      return ok({ seq: session.seq });
    }
    case 'sync': {
      if (session.lease !== hash(req.lease)) return { status: 409 };
      if (session.reload) return { status: 412 };
      if (req.ack > session.seq || req.state.length !== session.state.length) return { status: 400 };
      if (req.ack >= session.ack && (req.ack > session.ack || needsReport(session, req.state, now))) {
        session.state = req.state;
        session.seen = now;
        session.ack = req.ack;
      }
      session.queue = session.queue.filter(entry => entry.seq > session.ack && entry.until > now);
      return ok({ commands: session.queue.map(({ seq, action }) => ({ seq, action })) });
    }
  }
}

export async function standaloneRequest(db: D1Database | null, req: StandaloneRequest, now: number): Promise<Result> {
  if (req.action === 'start') return create(db, req.settings, now);
  if (req.action === 'stop') {
    const key = hash(req.dock);
    if (db) await db.prepare('DELETE FROM music_standalone WHERE dock_hash = ?').bind(key).run();
    else for (const [source, row] of local) if (row.dock_hash === key) local.delete(source);
    return ok();
  }
  const column = 'source' in req ? 'source_hash' : 'dock_hash';
  const key = hash('source' in req ? req.source : req.dock);
  // Do not fetch up to 2,000 track IDs on each poll.
  const version = req.action === 'load' || (req.action === 'read' && req.includeSettings) ? -1 :
    req.action === 'read' ? req.version ?? null : null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = db
      ? await db.prepare(`SELECT *, CASE WHEN ? <> json_extract(session, '$.version') THEN
          (SELECT settings FROM music_standalone_queue q WHERE q.source_hash = music_standalone.source_hash) END AS settings
          FROM music_standalone WHERE ${column} = ?`).bind(version, key).first<Row>()
      : Array.from(local.values()).find(entry => entry[column] === key);
    if (!row || row.expires_at <= now) return { status: 404 };
    const session: Session = JSON.parse(row.session);
    const result = apply(req, session, row, now);
    if (result.status !== 200 || req.action === 'read' ||
        await save(db, row, session, req.action === 'replace' ? req.settings : null, now)) return result;
  }
  return { status: 503 };
}
