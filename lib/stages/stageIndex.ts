import fs from 'node:fs';
import path from 'node:path';
import { readShippedFile } from '@/lib/content/shippedTable';
import { compareStageSummaries } from './stageSort';
import type { StageSummary } from './stageTypes';

const file = 'stages-index.json';
const disk = `public/${file}`;

/** The browser and server use the same immutable index for this build. */
export function createStageIndexReader(source: Parameters<typeof readShippedFile>[2] = {}) {
  let rows: StageSummary[] | undefined;
  let sorted: StageSummary[] | undefined;

  /** Cache successful reads only. Sharing pending I/O across Worker requests is unsafe. */
  async function readStageIndex(): Promise<readonly StageSummary[]> {
    if (rows) return rows;
    const loaded = await readShippedFile<StageSummary[]>(disk, file, source);
    if (!Array.isArray(loaded)) throw new Error('Invalid stage index');
    return rows ??= loaded;
  }

  /** Synchronous access for generators reading the individual stage files on disk. */
  function localStageIndex(): readonly StageSummary[] {
    return rows ??= JSON.parse(fs.readFileSync(path.join(source.root ?? process.cwd(), disk), 'utf8')) as StageSummary[];
  }

  function ordered(index: readonly StageSummary[]) {
    sorted ??= index.slice().sort(compareStageSummaries);
    return sorted.slice();
  }

  return {
    readStageIndex,
    localStageIndex,
    readSortedStageIndex: async () => ordered(await readStageIndex()),
    getStageSummaries: () => ordered(localStageIndex()),
  };
}

export const { readStageIndex, localStageIndex, readSortedStageIndex, getStageSummaries } = createStageIndexReader();
