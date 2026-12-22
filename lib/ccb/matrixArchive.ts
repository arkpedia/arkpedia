import fs from 'node:fs';
import type { MatrixArchive } from './matrix';

/** Older live releases and pinned browser fixtures predate the data importer. */
export function readMatrixArchive(): MatrixArchive {
  const file = fs.existsSync('data/ccb-matrix.json') ? 'data/ccb-matrix.json' : 'config/ccb-matrix.json';
  return JSON.parse(fs.readFileSync(file, 'utf8')) as MatrixArchive;
}
