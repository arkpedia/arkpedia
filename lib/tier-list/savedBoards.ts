import type { Edition } from '@/lib/edition/editions';
import { parseChart, type ChartState, type ChartCell } from './chart';
import { parseTierList, type TierListState } from './state';

export const BOARD_NAME_LIMIT = 60;
export const BOARD_LIMIT = 24;
export const BOARD_BYTES = 96 * 1024; // per edition, UTF-8 before the existing account gzip

export type BoardKind = 'tier' | 'chart';
export type SavedBoard = { edition: Edition; id: string; name: string; updatedAt: number } & (
  { kind: 'tier'; state: TierListState } | { kind: 'chart'; state: ChartState }
);

// v1 stores only the editor's values. Unlike a share link, a save keeps all chart
// modes, bingo marks, row IDs and the full precision of manually positioned tiles.
// Group repeated fields in tuples. Leave compression to the whole snapshot so it
// can share repeated IDs and labels between boards without per-board base64 costs.
const cells = (entries: ChartCell[]) => entries.map(({ label, items, color }) => color ? [label, items, color] : [label, items]);

export function packBoard(board: SavedBoard) {
  const { edition, id, name, updatedAt, kind, state: s } = board;
  const head = [edition, id, name, updatedAt, kind, s.title, s.zoom, s.names, s.rarities, s.kinds];
  if (board.kind === 'tier') {
    return [...head, board.state.rows.map(row => [row.id, row.label, row.color, row.items])];
  }
  const c = board.state;
  const bingo = c.bingo;
  return [...head, c.kind, c.cols, c.rows, cells(c.cells), c.showCellLabels, c.showGridHeaders, c.columnLabels, c.rowLabels,
    [c.axes.top, c.axes.bottom, c.axes.left, c.axes.right], [c.lines.horizontal, c.lines.vertical],
    c.points.map(p => [p.id, p.x, p.y]),
    bingo ? [bingo.size, bingo.title, cells(bingo.cells), bingo.free, bingo.marks, bingo.markColor] : null];
}

export const boardBytes = (data: unknown) => new TextEncoder().encode(JSON.stringify(data)).length;
export const boardNameKey = (name: string) => name.trim().toLowerCase();

function unpackCells(entries: unknown) {
  return Array.isArray(entries) ? entries.map(([label, items, color]) => ({ label, items, color })) : null;
}

function unpackBoard(value: unknown): SavedBoard | null {
  if (!Array.isArray(value)) return null;
  const [edition, id, name, updatedAt, kind, title, zoom, names, rarities, kinds] = value;
  if ((edition !== 'arknights' && edition !== 'endfield') || typeof id !== 'string' || !/^[a-z0-9-]{1,48}$/.test(id)
    || typeof name !== 'string' || !name.trim() || name !== name.trim() || name.length > BOARD_NAME_LIMIT
    || !Number.isSafeInteger(updatedAt) || updatedAt <= 0) return null;
  const meta = { edition, id, name, updatedAt };
  const common = { version: 1, title, zoom, names, rarities, kinds };
  if (kind === 'tier' && Array.isArray(value[10])) {
    const rows = value[10].map(([id, label, color, items]) => ({ id, label, color, items }));
    const state = parseTierList(JSON.stringify({ ...common, rows }));
    return state && { ...meta, kind, state };
  }
  if (kind !== 'chart') return null;
  const [mode, cols, rows, grid, showCellLabels, showGridHeaders, columnLabels, rowLabels,
    [top, bottom, left, right], [horizontal, vertical], points, bingo] = value.slice(10);
  if (!Array.isArray(points)) return null;
  const state = parseChart(JSON.stringify({
    ...common, kind: mode, cols, rows, cells: unpackCells(grid), showCellLabels, showGridHeaders, columnLabels, rowLabels,
    axes: { top, bottom, left, right }, lines: { horizontal, vertical }, points: points.map(([id, x, y]) => ({ id, x, y })),
    bingo: bingo && { size: bingo[0], title: bingo[1], cells: unpackCells(bingo[2]), free: bingo[3], marks: bingo[4], markColor: bingo[5] },
  }));
  return state && { ...meta, kind, state };
}

/** Reject malformed collections atomically. Never replace a damaged or newer save
 * with the subset this client happens to understand. */
export function parseBoardLibrary(value: unknown): SavedBoard[] | null {
  if (!Array.isArray(value) || value.length > 2 * BOARD_LIMIT) return null;
  try {
    const boards: SavedBoard[] = [];
    const ids = new Set<string>(), names = new Set<string>();
    const sizes = { arknights: 0, endfield: 0 };
    const counts = { arknights: 0, endfield: 0 };
    for (const entry of value) {
      const bytes = boardBytes(entry);
      if (bytes > BOARD_BYTES) return null;
      const board = unpackBoard(entry);
      if (!board || ids.has(board.id) || JSON.stringify(packBoard(board)) !== JSON.stringify(entry)) return null;
      const key = board.edition + ':' + board.kind + ':' + boardNameKey(board.name);
      if (names.has(key)) return null;
      sizes[board.edition] += bytes + 1;
      if (++counts[board.edition] > BOARD_LIMIT || sizes[board.edition] + 1 > BOARD_BYTES) return null;
      ids.add(board.id);
      names.add(key);
      boards.push(board);
    }
    return boards;
  } catch { return null; }
}
