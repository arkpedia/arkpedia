import type { NextApiRequest, NextApiResponse } from 'next';
import { readReleaseSource } from '@/lib/content/release';
import { readShippedFile } from '@/lib/content/shippedTable';
import type { StageBook } from '@/lib/is-planner/stageTypes';
import type { RunData } from '@/lib/is-planner/runTypes';
import { readThemes } from '@/lib/is-planner/readThemes';
import { themeSeason } from '@/lib/is-planner/themes';

async function loadSeason(season: number) {
  const stages = `is-planner/stages-${season}.json`;
  const runs = `is-planner/runs-${season}.json`;
  // Read the matching pair. Never combine a newly published stage with an old relic table.
  try {
    const [book, run] = await Promise.all([stages, runs].map(file => readReleaseSource(file, 6_000_000, false))) as [StageBook | null, RunData | null];
    if (book?.season === season && run?.season === season) return { book, run };
  } catch (error) {
    console.warn('[is-planner] Using shipped season', season, error instanceof Error && error.message);
  }
  const [book, run] = await Promise.all([
    readShippedFile<StageBook>(`data/${stages}`, `_tables/${stages}`),
    readShippedFile<RunData>(`data/${runs}`, `_tables/${runs}`),
  ]);
  return { book, run };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return void res.status(405).end();
  }
  // Only a theme the published list offers, so a new season needs no app release.
  const season = themeSeason(req.query.season, await readThemes());
  if (season === undefined) return void res.status(404).end();
  try {
    const { book, run } = await loadSeason(season);
    if (book.season !== season || run.season !== season || !book.stages?.length || !book.difficulties?.length || !run.artifacts?.length) {
      throw new Error('Incomplete season');
    }
    res.json({ book, run });
  } catch {
    res.status(503).end();
  }
}
