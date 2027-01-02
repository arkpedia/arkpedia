import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {coveragePlan,listedCases} from '../ci/browser-coverage.mjs';

const repository=fileURLToPath(new URL('../../',import.meta.url));
const cli=path.join(repository,'node_modules/playwright/cli.js');
const helper=path.join(repository,'scripts/ci/browser-shards.mjs');
const timings=path.join(repository,'scripts/ci/browser-timings.mjs');
const site=path.join(repository,'scripts/ci/browser-site.mjs');
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'browser-shard-cli-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.symlinkSync(path.join(repository,'node_modules'),root+'/node_modules','dir');
  fs.mkdirSync(root+'/tests/browser',{recursive:true});fs.mkdirSync(root+'/.cache');
  fs.writeFileSync(root+'/package-lock.json','{}');fs.writeFileSync(root+'/tests/browser/data-pin.json','{}');
  fs.writeFileSync(root+'/playwright.config.cjs','module.exports={testDir:"./tests",workers:1,projects:[{name:"desktop",testIgnore:"**/layout-census-after.spec.ts"},{name:"mobile",testIgnore:"**/layout-census-after.spec.ts"},{name:"after-census",testMatch:"**/layout-census-after.spec.ts"}]};');
  for(const [name,index] of [['alpha',1],['beta',2],['gamma',3],['delta',4]])fs.writeFileSync(root+'/tests/'+name+'.spec.ts',[
    'const {test}=require("@playwright/test");const fs=require("node:fs");',
    'test("case",({},info)=>{fs.mkdirSync("test-results/layout-census-stack-align",{recursive:true});',
    'fs.writeFileSync("test-results/layout-census-stack-align/"+info.project.name+"-'+index+'.json",JSON.stringify({width:info.project.name==="desktop"?1440:390,route:"/'+name+'",seen:[]}));});',
  ].join('\n'));
  fs.writeFileSync(root+'/tests/layout-census-after.spec.ts',[
    'const {test,expect}=require("@playwright/test");const fs=require("node:fs");',
    'test("global completion",()=>{expect(fs.readdirSync(process.env.ARKPEDIA_CENSUS_STACK_DIR).length).toBe(8);});',
  ].join('\n'));
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git(['init','-q']);git(['config','user.email','ci-fixture@example.invalid']);git(['config','user.name','CI fixture']);
  git(['add','tests','package-lock.json','playwright.config.cjs']);
  git(['-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null','commit','-qm','fixture']);
  const env={...process.env,GITHUB_RUN_ID:'17',CI:'1'};
  const run=(file,args=[],extra={})=>execFileSync(process.execPath,[file,...args],{cwd:root,env:{...env,...extra},encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000});
  const inventory=JSON.parse(run(cli,['test','--list','--reporter=json']));
  const coverage=coveragePlan({lane:'full',reason:'fixture',selected:['tests/browser/alpha.spec.ts','tests/browser/beta.spec.ts','tests/browser/gamma.spec.ts','tests/browser/delta.spec.ts','tests/browser/layout-census-after.spec.ts'],omitted:[]},inventory);
  const plan={commit:git(['rev-parse','HEAD']),tree:git(['rev-parse','HEAD^{tree}']),runId:17,policySha256:'c'.repeat(64),coverage};
  fs.writeFileSync(root+'/.cache/browser-plan.json',JSON.stringify(plan));
  run(helper,['plan']);
  return {root,run,plan};
}
test('real Playwright reporters survive partition, isolated execution, census collection and completion', {timeout:60000}, t=>{
  const {root,run,plan}=fixture(t);
  const partition=JSON.parse(fs.readFileSync(root+'/.cache/browser-shards-plan.json','utf8'));
  const prefix=root+'/.cache/browser-shard-downloads/browser-result-'+partition.planSha256+'-';
  for(let index=1;index<=8;index++) {
    run(helper,['prepare',String(index),'8']);
    const annotations=run(cli,['test','--test-list','.cache/browser-shard-tests.txt','--project','desktop','--project','mobile','--reporter=json,github'],
      {PLAYWRIGHT_JSON_OUTPUT_FILE:'.cache/browser-shard-report.json'});
    assert.match(annotations,/::notice .*Playwright Run Summary/);
    run(helper,['record',String(index),'8']);
    fs.mkdirSync(root+'/.cache/browser-shard-downloads',{recursive:true});
    fs.renameSync(root+'/.cache/browser-shard-result',prefix+index);
  }
  run(helper,['merge']);
  run(cli,['test','--test-list','.cache/browser-completion-tests.txt','--project','after-census','--no-deps',
    '--output','test-results-completion','--reporter=json'],{PLAYWRIGHT_JSON_OUTPUT_FILE:'.cache/browser-completion-report.json',
      ARKPEDIA_CENSUS_STACK_DIR:'.cache/census-stack-align'});
  run(helper,['complete']);run(helper,['verify-full']);
  const merged=JSON.parse(fs.readFileSync(root+'/.cache/browser-results.json','utf8'));
  assert.equal(listedCases(merged).length,plan.coverage.selected.length);
  assert.equal(fs.readdirSync(root+'/.cache/census-stack-align').length,8);
  const replay = () => run(timings, ['replay', '.cache/browser-shard-downloads']);
  assert.match(replay(), /cases: 8/);
  fs.rmSync(prefix+'8',{recursive:true});
  assert.throws(replay, /Expected a complete browser matrix/);
  assert.throws(()=>run(helper,['merge']),/Command failed/);
  partition.shards.pop();
  fs.writeFileSync(root+'/.cache/browser-shards-plan.json', JSON.stringify(partition));
  assert.throws(() => run(helper, ['verify-full']), /partition differs from the checked plan/);
});
test('the Zstandard site archive excludes caches and rejects changed inputs, unsafe paths and links', {timeout:60000}, t=>{
  const {root,run}=fixture(t);
  for(const dir of ['.next/server','.next/cache','.next/standalone','data','public'])fs.mkdirSync(root+'/'+dir,{recursive:true});
  for(const file of ['.next/server/entry.js','.next/cache/not-shared','.next/standalone/not-shared','data/table.json','public/art.json','.env'])
    fs.writeFileSync(root+'/'+file,'fixture');
  fs.linkSync(root+'/.next/server/entry.js',root+'/.next/server/copy.js');
  fs.writeFileSync(root+'/.cache/native-media-delivery.json','{}');
  const story = root+'/.cache/story-supplement';
  fs.mkdirSync(story);
  const indexes = ['aliases.json','related-links.json'];
  fs.mkdirSync(story+'/aliases.json');
  assert.throws(()=>run(site,['pack']),/Expected a browser metadata file/);
  fs.rmdirSync(story+'/aliases.json');
  for(const file of indexes)fs.writeFileSync(story+'/'+file,JSON.stringify({file}));
  fs.writeFileSync(story+'/not-shared.json','{}');
  // An incompressible file exercises multiple reads and a partial final buffer.
  fs.writeFileSync(root+'/public/large.bin', randomBytes(1024 * 1024 + 12345));
  run(site,['pack']);
  const archivePath = '.cache/browser-site.tar.zst';
  const archive = fs.readFileSync(path.join(root, archivePath));
  const manifest = JSON.parse(fs.readFileSync(root+'/.cache/browser-site-manifest.json', 'utf8'));
  assert.ok(archive.length > 1024 * 1024);
  assert.equal(manifest.archiveSha256, createHash('sha256').update(archive).digest('hex'));
  const listing=execFileSync('tar',['--zstd', '-tf', archivePath],{cwd:root,encoding:'utf8'});
  assert.match(listing,/data\/table.json/);assert.ok(!/not-shared|\.env/.test(listing));
  fs.rmSync(root+'/public',{recursive:true});
  fs.rmSync(story,{recursive:true});
  run(site,['restore']);
  assert.equal(fs.readFileSync(root+'/public/art.json','utf8'),'fixture');
  assert.deepEqual(fs.readdirSync(story).sort(),indexes);
  for(const file of indexes)assert.deepEqual(JSON.parse(fs.readFileSync(story+'/'+file,'utf8')),{file});
  fs.writeFileSync(root+'/tests/browser/data-pin.json','{"changed":true}');
  assert.throws(()=>run(site,['restore']),/identity differs: pinSha256/);
  fs.writeFileSync(root+'/tests/browser/data-pin.json','{}');
  fs.appendFileSync(path.join(root, archivePath), 'changed');
  assert.throws(() => run(site, ['restore']), /archive checksum differs/);

  // Bind the checksum to each malformed archive so we exercise path/type checks.
  fs.symlinkSync('art.json', root+'/public/link.json');
  for (const [entry, expected] of [['.env', /Unsafe browser site archive path/], ['public/link.json', /link or special file/]]) {
    execFileSync('tar', ['--zstd', '-cf', archivePath, entry], { cwd: root });
    manifest.archiveSha256 = createHash('sha256').update(fs.readFileSync(path.join(root, archivePath))).digest('hex');
    fs.writeFileSync(root+'/.cache/browser-site-manifest.json', JSON.stringify(manifest));
    assert.throws(() => run(site, ['restore']), expected);
  }
});
