import { promises as fs } from 'node:fs';
import path from 'node:path';
import { loadRelease, readReleaseSource, type KeptSource } from '@/lib/content/release';

/** A record of Arkpedia Endfield as the published data release has it, or null when that release
 *  has none. A build or a local server without a release reads its own data/ instead; with neither,
 *  it throws, so a page that cannot be made is never kept as one with nothing on it. */
export async function findEndfieldRecord(file: string, maxBytes: number, kept?: KeptSource): Promise<unknown> {
  if (await loadRelease()) return readReleaseSource(file, maxBytes, kept);
  const data = path.join(process.cwd(), 'data');
  try {
    const value: unknown = JSON.parse(await fs.readFile(path.join(data, file), 'utf8'));
    return typeof kept === 'function' ? kept(value) : value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    await fs.access(data);
    return null;
  }
}

/** The same, for what cannot do without the record. */
export async function readEndfieldRecord(file: string, maxBytes: number): Promise<unknown> {
  const value = await findEndfieldRecord(file, maxBytes);
  if (value === null) throw new Error(`The release has no ${file}`);
  return value;
}
