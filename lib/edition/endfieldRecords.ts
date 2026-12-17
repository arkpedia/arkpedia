import { promises as fs } from 'node:fs';
import path from 'node:path';
import { readReleaseSource } from '@/lib/content/release';

/** A record of Arkpedia Endfield as the published data release has it. Throws when it has none. */
export async function readEndfieldRecord(file: string, maxBytes: number): Promise<unknown> {
  let value = await readReleaseSource(file, maxBytes);
  // A local server runs without a release: its own data/ stands in.
  if (value === null && process.env.NODE_ENV === 'development') {
    value = JSON.parse(await fs.readFile(path.join(process.cwd(), 'data', file), 'utf8'));
  }
  if (value === null) throw new Error(`The release has no ${file}`);
  return value;
}
