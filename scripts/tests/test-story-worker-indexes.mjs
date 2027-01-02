import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const require = createRequire(import.meta.url);
const next = require('../../next.config.js')('phase-test');
const dir = '.cache/story-supplement/';
const index = name => JSON.parse(readFileSync(dir + name + '.json', 'utf8'));

test('the Worker can read the bundled Story indexes and word counts with no local files or external requests', async () => {
  // Compile the actual lookup paths. The only input at runtime is the
  // emitted Worker module. workerd has no access to the app checkout.
  const { outputFiles, metafile } = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { storyStageLinks, storyStageModeUrl } from './lib/story/storyStageLinks';
      import { relatedOperatorName, relatedEventName } from './lib/story/relatedLinks';
      import { storylines } from './lib/story/storyNext';
      import { canonicalStoryPart } from './lib/story/storyAliases';
      import { sectionWords } from './lib/story/storyReadingStats';
      export default { fetch() {
        return Response.json({
          stage: storyStageLinks('act34side').find(row => row[0] === 'BP-EX-8'),
          mode: storyStageModeUrl('rogue_1'),
          operator: relatedOperatorName('uniequip_002_amiya2'),
          event: relatedEventName('act34side'),
          line: storylines[0],
          part: canonicalStoryPart('rogue_1', 7),
          words: ['main_0','sandbox_2','rogue_1'].map(id => sectionWords(id, 0)),
        });
      } };
    ` },
    tsconfig:'tsconfig.json', platform:'browser', target:'es2022', format:'esm',
    write:false, bundle:true, minify:true, metafile:true,
    define:{ 'process.env.NODE_ENV':'"production"', 'process.env.ARKPEDIA_WORKER':'"1"',
      'process.env.NEXT_PUBLIC_LOCAL_TERRA_ART':'""', 'process.env.NEXT_PUBLIC_LOCAL_STORY_READER':'""' },
  });
  const inputs = Object.keys(metafile.inputs).filter(name => name.startsWith(dir)).sort();
  assert.ok(metafile.inputs['lib/story/pinnedReadingWords.json']);
  assert.equal(inputs.length, 7);
  const shared = inputs.filter(name => !name.endsWith('-words.json'));
  assert.equal(shared.length, 5);
  for (const route of ['/story','/story/read','/story/people','/manga','/npcs','/account']) {
    const bundled = next.outputFileTracingExcludes[route].filter(path => path.startsWith(dir));
    assert.deepEqual(bundled.sort(), route === '/story' ? inputs : shared, route);
  }
  assert.equal(outputFiles.length, 1);
  const script = outputFiles[0].text;
  assert.equal(script.includes('.cache/'), false);
  let requests = 0;
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules:true, compatibilityDate:'2026-10-19', script,
    outboundService: async () => { requests++; return new Response(null, { status:403 }); },
  }));
  try {
    const response = await mf.dispatchFetch('http://localhost/');
    assert.equal(response.status, 200);
    const links = index('related-links');
    const expected = {
      stage:index('stage-links').act34side?.find(row => row[0] === 'BP-EX-8'),
      mode:index('stage-modes').includes('rogue_1') ? '/stages/content/rogue_1' : undefined,
      operator:links.operators.uniequip_002_amiya2,
      event:links.events.act34side,
      line:index('storylines')[0],
      part:2,
      words:[796,505,95],
    };
    assert.deepEqual(await response.json(), JSON.parse(JSON.stringify(expected)));
    assert.equal(requests, 0);
  } finally {
    await mf.dispose();
  }
});
