import { useSyncExternalStore } from 'react';
import type { Edition } from '@/lib/edition/editions';
import { BOARD_LIBRARY_EVENT, BOARD_LIBRARY_KEY, BOARD_SAVE_EVENT } from './boardKeys';
import { parseChart, type ChartState } from './chart';
import { parseTierList, type TierListState } from './state';
import { BOARD_BYTES, BOARD_LIMIT, BOARD_NAME_LIMIT, boardBytes, boardNameKey, packBoard, parseBoardLibrary,
  type BoardKind, type SavedBoard } from './savedBoards';

export { BOARD_LIMIT, BOARD_NAME_LIMIT, type BoardKind, type SavedBoard } from './savedBoards';

export type BoardResult = { ok: true; id: string } | {
  ok: false; error: 'name' | 'duplicate' | 'missing' | 'invalid' | 'full' | 'storage';
};

function subscribe(update: () => void) {
  window.addEventListener(BOARD_LIBRARY_EVENT, update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener(BOARD_LIBRARY_EVENT, update);
    window.removeEventListener('storage', update);
  };
}

function readLibrary(raw: string | null) {
  if (raw === null) return [];
  try { return parseBoardLibrary(JSON.parse(raw)); } catch { return null; }
}

const empty: SavedBoard[] = [];
let cached: string | null = null;
let visible: Record<Edition, SavedBoard[]> = { arknights: empty, endfield: empty };

function snapshot(edition: Edition) {
  let raw: string | null;
  try { raw = window.localStorage.getItem(BOARD_LIBRARY_KEY); } catch { return empty; }
  if (cached !== raw) {
    const boards = readLibrary(raw) ?? [];
    cached = raw;
    visible = { arknights: boards.filter(b => b.edition === 'arknights'), endfield: boards.filter(b => b.edition === 'endfield') };
  }
  return visible[edition];
}

export function useSavedBoards(edition: Edition) {
  return useSyncExternalStore(subscribe, () => snapshot(edition), () => empty);
}

// Always edit the latest stored collection, not the list from an earlier render.
// Only a successful change notifies subscribers and asks the existing account
// provider to sync. Editing a draft never creates new copies.
function edit(change: (boards: SavedBoard[]) => BoardResult): BoardResult {
  try {
    const storage = window.localStorage;
    const previous = storage.getItem(BOARD_LIBRARY_KEY);
    const boards = readLibrary(previous);
    if (!boards) return { ok: false, error: 'invalid' };
    const result = change(boards);
    if (!result.ok) return result;
    const next = boards.length ? JSON.stringify(boards.map(packBoard)) : null;
    if (previous === next) return result;
    if (next === null) storage.removeItem(BOARD_LIBRARY_KEY);
    else storage.setItem(BOARD_LIBRARY_KEY, next);
    window.dispatchEvent(new Event(BOARD_LIBRARY_EVENT));
    window.dispatchEvent(new Event(BOARD_SAVE_EVENT));
    return result;
  } catch { return { ok: false, error: 'storage' }; }
}

export function saveBoard(edition: Edition, kind: BoardKind, label: string, input: TierListState | ChartState, replaceId?: string): BoardResult {
  const name = label.trim();
  if (!name || name.length > BOARD_NAME_LIMIT) return { ok: false, error: 'name' };
  return edit(boards => {
    const sameMaker = boards.filter(b => b.edition === edition && b.kind === kind);
    const previous = sameMaker.find(b => b.id === replaceId);
    if (replaceId !== undefined && !previous) return { ok: false, error: 'missing' };
    if (sameMaker.some(b => b !== previous && boardNameKey(b.name) === boardNameKey(name))) return { ok: false, error: 'duplicate' };
    const raw = JSON.stringify(input);
    const meta = { edition, id: replaceId ?? crypto.randomUUID(), name, updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1) };
    let board: SavedBoard;
    if (kind === 'tier') {
      const state = parseTierList(raw);
      if (!state) return { ok: false, error: 'invalid' };
      board = { ...meta, kind, state };
    } else {
      const state = parseChart(raw);
      if (!state) return { ok: false, error: 'invalid' };
      board = { ...meta, kind, state };
    }
    if (previous) {
      if (previous.name === name && JSON.stringify(previous.state) === JSON.stringify(board.state)) return { ok: true, id: previous.id };
      boards.splice(boards.indexOf(previous), 1);
    }
    boards.unshift(board);
    const own = boards.filter(b => b.edition === edition);
    if (own.length > BOARD_LIMIT || boardBytes(own.map(packBoard)) > BOARD_BYTES) return { ok: false, error: 'full' };
    // A lenient editor import may have needed repairs. Never store a copy
    // that would fail the strict cloud and backup reader on the next open.
    if (!parseBoardLibrary([packBoard(board)])) return { ok: false, error: 'invalid' };
    return { ok: true, id: board.id };
  });
}

export function deleteBoard(edition: Edition, id: string): BoardResult {
  return edit(boards => {
    const index = boards.findIndex(board => board.edition === edition && board.id === id);
    if (index < 0) return { ok: false, error: 'missing' };
    boards.splice(index, 1);
    return { ok: true, id };
  });
}
