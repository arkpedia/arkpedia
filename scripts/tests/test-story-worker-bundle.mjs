import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { relative } from 'node:path';
import test from 'node:test';
import { transformSync } from 'esbuild';
const require = createRequire(import.meta.url);
const { webpack } = require('next/dist/compiled/webpack/webpack');
const next = require('../../next.config.js')('phase-test');

// Compile the actual import sites, including webpack's dynamic JSON context.
// Leave unrelated imports external and keep both compilations in memory.
async function bundle(isServer) {
  const { plugins } = next.webpack({ plugins: [], module: { rules: [] } }, { webpack, isServer });
  const entry = ['./pages/story.tsx', './pages/story/read.tsx', './lib/story/storyParticles.ts',
    './components/story/StoryReaderPanelSequence.tsx', './pages/game-modes/is.tsx'];
  const imports = new Set([...entry, '@/components/story/StoryMapView', '@/components/story/StoryTools',
    '@/components/story/useStoryReaderSettings', '@/components/story/StoryReader', '@/components/story/StoryFilmReader',
    '@/components/story/MangaReader', '@/components/story/ChapterDialog', './StoryLibrary', './StoryFurniture', '@/lib/story/storyEffectPackage',
    './storyEffectData.json', './storyParticleEmissions.json',
    '@/lib/story/storyPanelTimeline', '@/components/is-planner/Planner', '@/lib/is-planner/readThemes']);
  const compiler = webpack({
    mode: 'none', target: isServer ? 'node' : 'web', entry,
    resolve: { alias: { '@': process.cwd() }, extensions: ['.ts', '.tsx', '.js', '.json'] },
    plugins: plugins.filter(plugin => plugin instanceof webpack.IgnorePlugin),
    externals: [({ context, request }, done) => imports.has(request) || context.endsWith('storyEffectData')
      ? done() : done(null, 'commonjs ' + request)],
  });
  const name = 'StoryReaderBundleTest';
  compiler.hooks.shouldEmit.tap(name, () => false);
  compiler.hooks.compilation.tap(name, compilation => {
    webpack.NormalModule.getCompilationHooks(compilation).readResource.for(undefined).tap({ name, stage: -1 }, ({ resourcePath }) => {
      if (!/\.tsx?$/.test(resourcePath)) return;
      return transformSync(readFileSync(resourcePath, 'utf8'), {
        loader: resourcePath.endsWith('.tsx') ? 'tsx' : 'ts', jsx: 'automatic', format: 'esm',
      }).code;
    });
  });
  try {
    const stats = await new Promise((resolve, reject) => compiler.run((err, stats) => err ? reject(err) : resolve(stats)));
    assert.deepEqual(stats.compilation.errors.map(e => e.message), []);
    return new Set([...stats.compilation.modules].filter(m => m.resource).map(m => relative(process.cwd(), m.resource).replaceAll('\\', '/')));
  } finally { await new Promise(resolve => compiler.close(resolve)); }
}

test('the Worker keeps the reader shell and IS props while the browser retains every lazy playback chunk and planner', async () => {
  const server = await bundle(true);
  const browser = await bundle(false);
  assert.ok(server.has('components/story/StoryMapView.tsx'));
  assert.ok(server.has('components/story/useStoryReaderSettings.ts'));
  assert.ok(server.has('lib/is-planner/readThemes.ts'));
  const episodes = readdirSync('lib/story/storyEffectData').filter(file => file.endsWith('.json'));
  assert.ok(episodes.length > 0);
  for (const path of ['components/story/StoryReader.tsx', 'components/story/StoryFilmReader.tsx',
    'components/story/MangaReader.tsx', 'components/story/ChapterDialog.tsx', 'components/story/StoryLibrary.tsx',
    'components/story/StoryFurniture.tsx', 'lib/story/storyEffectData.json', 'lib/story/storyParticleEmissions.json', 'lib/story/storyPanelTimeline.ts',
    'components/is-planner/Planner.tsx', ...episodes.map(file => 'lib/story/storyEffectData/' + file)]) {
    assert.equal(server.has(path), false, path);
    assert.equal(browser.has(path), true, path);
  }
});
