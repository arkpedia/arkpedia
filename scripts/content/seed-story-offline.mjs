/** Local review only. Feed the ordinary checksum and projection checks
 * from the exact data commits, including commits without a public remote. */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { seedStoryData } from './seed-story-data.mjs';

const paths = new Set([
  'supplement/manifest', 'supplement/story-manga-dates', 'supplement/story-release-dates', 'supplement/sandbox_2',
  ...Array.from({ length:7 }, (_, i) => 'supplement/sandbox_2/' + i),
  'catalogue-supplement', 'related', 'guide', 'language-titles', 'language-synopses',
]);
for (const language of ['en', 'jp', 'kr', 'cn', 'tw']) {
  if (language !== 'en') paths.add('catalogue-languages/' + language);
  for (const name of ['battle', 'lore', 'writings', 'tutorials']) paths.add(name + '/' + language);
}

export function localStorySource(repository) {
  if (!repository) throw Error('Pass a local arkpedia-data checkout');
  const directory = path.resolve(repository);
  return async function read(url) {
    const match = /^https:\/\/raw\.githubusercontent\.com\/arkpedia\/arkpedia-data\/([a-f0-9]{40})\/importer\/story-([a-z0-9_/-]+)\.json$/.exec(url);
    if (!match || !paths.has(match[2])) throw Error('Unexpected offline Story source');
    const bytes = execFileSync('git', ['-C', directory, 'cat-file', 'blob', match[1] + ':importer/story-' + match[2] + '.json'], {
      env:{ ...process.env, GIT_NO_LAZY_FETCH:'1' }, maxBuffer:5 * 1024 * 1024,
    });
    return new Response(bytes);
  };
}

export async function seedStoryOffline(root, repository) {
  await seedStoryData({ root, fetchImpl:localStorySource(repository) });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  await seedStoryOffline(process.cwd(), process.argv[2]);
  console.log('Verified and staged local Story text in the app cache and versioned public folders.');
}
