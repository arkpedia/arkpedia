// Immutable, same-run fixture site shared by browser runners. No credentials or caches travel.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const ARCHIVE = '.cache/browser-site.tar.zst', MANIFEST = '.cache/browser-site-manifest.json';
const DIRECTORIES = ['.next','data','public'];
// Shards collect tests from source. Bookmark and native reader imports need
// these two generated indexes, but no downloaded Story sources or other caches.
const METADATA = ['.cache/browser-plan.json','.cache/browser-shards-plan.json','.cache/native-media-delivery.json',
  '.cache/story-supplement/aliases.json','.cache/story-supplement/related-links.json'];
const FILES = [...DIRECTORIES,...METADATA];
const git = args => execFileSync('git',args,{encoding:'utf8'}).trim();
const requireValue = (value,message) => {if (!value) throw Error(message);};

// Avoid loading the entire site into memory on every runner.
function sha(file) {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  try {
    for (;;) {
      const bytes = fs.readSync(fd, buffer);
      if (!bytes) return hash.digest('hex');
      hash.update(buffer.subarray(0, bytes));
    }
  } finally {
    fs.closeSync(fd);
  }
}

export function validateSiteManifest(manifest, identity, archiveSha256) {
  requireValue(manifest?.schema === 1 && /^[a-f0-9]{64}$/.test(archiveSha256), 'Invalid browser site manifest');
  for (const key of ['commit','tree','runId','lockSha256','pinSha256'])
    requireValue(identity[key] !== undefined && manifest[key] === identity[key], 'Browser site identity differs: '+key);
  requireValue(manifest.archiveSha256 === archiveSha256, 'Browser site archive checksum differs');
}
export function safeArchiveEntry(entry) {
  if (typeof entry !== 'string' || !entry || entry.startsWith('/') || entry.includes('\\') || entry.split('/').some(p => p === '..')) return false;
  if (METADATA.includes(entry)) return true;
  const name = entry.replace(/\/$/,'');
  return DIRECTORIES.some(root => name === root || name.startsWith(root+'/'))
    && !/^\.next\/(?:cache|standalone)(?:\/|$)/.test(name);
}
function identity() {
  const runId = Number(process.env.GITHUB_RUN_ID);
  requireValue(Number.isSafeInteger(runId) && runId>0,'Missing browser build run');
  return {commit:git(['rev-parse','HEAD']),tree:git(['rev-parse','HEAD^{tree}']),runId,
    lockSha256:sha('package-lock.json'),pinSha256:sha('tests/browser/data-pin.json')};
}
function ordinary(file) {
  if (/^\.next\/(?:cache|standalone)(?:\/|$)/.test(file)) return;
  const stat=fs.lstatSync(file);
  requireValue(!stat.isSymbolicLink(),'Browser bundle cannot contain symbolic links: '+file);
  if(METADATA.includes(file))requireValue(stat.isFile(),'Expected a browser metadata file: '+file);
  if(stat.isDirectory()) for(const name of fs.readdirSync(file)) ordinary(path.join(file,name));
  else requireValue(stat.isFile(),'Browser bundle contains a special file: '+file);
}
function archiveListing(options) {
  return execFileSync('tar', ['--zstd', '--numeric-owner', options, ARCHIVE], {
    encoding: 'utf8', maxBuffer: 16_000_000,
  }).trim().split('\n');
}

function main() {
  if(process.argv[2]==='pack'){
    for(const file of FILES) ordinary(file);
    execFileSync('tar', [
      '--zstd', '--hard-dereference', '--exclude=.next/cache', '--exclude=.next/standalone',
      '-cf', ARCHIVE, ...FILES,
    ], { stdio: 'inherit', env: { ...process.env, ZSTD_CLEVEL: '5' } });
    fs.writeFileSync(MANIFEST,JSON.stringify({schema:1,...identity(),archiveSha256:sha(ARCHIVE)}));
    console.log('Packed source-bound browser site ('+fs.statSync(ARCHIVE).size+' bytes)');return;
  }
  if(process.argv[2]==='restore'){
    validateSiteManifest(JSON.parse(fs.readFileSync(MANIFEST,'utf8')),identity(),sha(ARCHIVE));
    const entries = archiveListing('-tf');
    requireValue(entries.length>0 && entries.every(safeArchiveEntry),'Unsafe browser site archive path');
    const types = archiveListing('-tvf');
    requireValue(types.every(line=>/^[-d]/.test(line)),'Browser site archive contains a link or special file');
    execFileSync('tar', ['--zstd', '-xf', ARCHIVE, '--no-same-owner', '--no-same-permissions'], { stdio: 'inherit' });
    console.log('Restored exact-source browser site');return;
  }
  throw Error('Use pack or restore');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{main();}catch(error){console.error(error.message);process.exitCode=1;}
}
