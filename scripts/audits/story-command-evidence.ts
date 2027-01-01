/** Browser checks are deliberately separate from source disposition.
 * A local film, fallback image or tutorial never grants media approval or
 * implies that a web reader executed a game client instruction. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { approvedStoryMotion } from '../../lib/story/storyMotionApproval';
import { storyFilms, storyIllustrations, storyMotion } from '../../lib/story/storyMotion';
import type { Occurrence, reconcile } from './story-command-reconciliation';

type Observation = {
  location:string; section:string; index:number; target:string; kind:string;
  engine:string; mode:string; observation:string; passed:boolean;
};
type Manifest = { schema:number; sourceDigest:string; rows:(Observation & { evidence:string })[] };
type Result = Observation & {
  behavior:string; path:string; lane:string; start:number; measurement:Record<string,unknown>;
};
type Artifact = {
  schema:number; sourceDigest:string; engine:string; mode:string; privateRequests:number; rows:Result[];
  assetRevision?:string; assets?:string[]; cookieRequests?:number; failures?:number;
  opening?:{ film:string; after:string; before:string; approved:boolean; passed:boolean; behavior:string;
    measurement:Record<string,unknown> };
};

// A developer's private picker result cannot stand in for the immutable
// package. Require the exact CDN files on both engines, then deliberately
// withhold the six films and six scene documents to verify the fallbacks.
function checkPackage(document:Artifact) {
  const { mode, opening, assets } = document;
  assert(approvedStoryMotion && storyMotion && document.assetRevision === approvedStoryMotion.assetRevision,
    'Wrong Story motion revision');
  const prefix = 'https://assets.arkpedia.net/arkpedia/arkpedia-image-assets/' + document.assetRevision + '/story-motion/';
  const files = Object.values(storyFilms).map(name => prefix + 'videos/' + name + '.json');
  for (const art of storyIllustrations) {
    const root = prefix + 'illustrations/' + art + '/' + encodeURIComponent(art + '[ui]');
    files.push(root + '.json');
    const scene = storyMotion.illustration(art);
    assert(scene);
    if (mode === 'package') for (let i=0; i<scene.count; i++) files.push(root + '/' + i + '.png');
  }
  assert(Array.isArray(assets) && document.cookieRequests === 0 && Number.isInteger(document.failures) &&
    (mode === 'package' ? document.failures === 0 : document.failures! >= files.length), 'Invalid motion request evidence');
  assert.deepEqual([...assets].sort(), files.sort(), 'Incomplete or unexpected Story motion files');
  assert(opening && opening.passed && opening.approved && opening.film === '02' && opening.after === 'main_14/38' &&
    opening.before === 'main_14/41' && opening.behavior === (mode === 'package' ? 'video' : 'caption'),
    'Missing 14-22 opening');
  const m = opening.measurement;
  assert(m?.at === 6 && typeof m.ms === 'number' && m.ms >= 5800 && m.destination === 41 &&
    m.asset === prefix + 'videos/02.mp4.json' && (mode === 'package'
      ? m.advanced === true && m.muted === true && m.paused === true && m.controls === true && m.blob === true
      : typeof m.text === 'string' && m.text.trim()), 'Invalid 14-22 opening playback or continuation');
}

// Check the browser observations themselves. A passed flag next to a
// placeholder, a silent timeout or a navigation to the wrong part fails.
function checkMeasurement({ location, behavior, index, start, lane, measurement:m }:Result, source:Occurrence) {
  assert(m && typeof m === 'object', 'Missing measurement ' + location);
  if (behavior === 'tutorial' || behavior === 'home') {
    const home = behavior === 'home';
    assert(m.escape === 'same row' && m.destination === (home ? 2 : 1) && m.homeLink === home &&
      m.control === (home ? 'home' : 'battleTutorial') && typeof m.ms === 'number' && m.ms >= start * 1000 - 60,
    'Wrong game handoff ' + location);
  }
  if (behavior === 'video' || behavior === 'caption') {
    const closing = lane === 'outro';
    assert(m.at === start && m.phase === (closing ? 'closing' : 'turn') &&
      typeof m.ms === 'number' && m.ms >= start * 1000 - (index === 0 ? 1300 : 200) && (!closing || m.destination === 24),
    'Incorrect film timing or continuation ' + location);
    if (behavior === 'video') {
      assert(typeof m.width === 'number' && m.width >= 1280 && m.height === 720 &&
        typeof m.duration === 'number' && m.duration > 2 && m.muted === true && m.paused === true &&
        m.controls === true && m.advanced === true && (closing || typeof m.resumed === 'number' && m.resumed > 1.2),
      'Story film failed playback or resume ' + location);
    } else {
      const rect = m.rect as { width:number; height:number } | undefined;
      assert(typeof m.text === 'string' && m.text.trim() && rect && rect.width > 0 && rect.height > 0,
        'Missing film description ' + location);
    }
  }
  if (source.review?.panel?.kind === 'illustration') {
    const { fallback, from, to } = source.review.panel;
    const cue = source.after.cue;
    assert(cue?.kind === 'panel' && m.delay === start && fallback && from != null && to != null &&
      m.source === (behavior === 'canvas' ? source.review.basis === 'approvedMedia' ? 'package' : 'private' : fallback),
      'Wrong illustration source or delay ' + location);
    if (behavior !== 'image') {
      assert(typeof m.midpoint === 'number' && Math.abs(m.midpoint - (from + to) / 2) < .045 &&
        typeof m.entry === 'number' && Math.abs(m.entry - to) < .002 &&
        typeof m.width === 'number' && m.width > 0 && typeof m.height === 'number' && m.height > 0 &&
        typeof m.samples === 'number' && m.samples > 0, 'Missing illustration frames ' + location);
      if (location === 'act49side/22:81' || location === 'act49side/22:169') {
        assert(m.cleared === true, 'Transient panel remained after seek ' + location);
      } else {
        const settled = m.settled as { width:number; height:number; samples:number } | undefined;
        assert(settled && settled.width === 1280 && settled.height === 720 && settled.samples > 0,
          'Lost illustration on seek ' + location);
      }
    }
    if (cue.entryFrom == null) {
      assert(cue.zoom != null && m.zoom === cue.zoom && m.zoomTime === cue.duration && m.moveTime === cue.duration &&
        m.cameraDelay === start && typeof m.intermediateScale === 'number' && typeof m.fromScale === 'number' &&
        cue.zoom < m.intermediateScale && m.intermediateScale < m.fromScale && m.finalScale === cue.zoom,
      'Incorrect camera transition ' + location);
    }
  }
}

export function playerEvidence(review:Pick<ReturnType<typeof reconcile>, 'occurrences' | 'sourceDigest'>, file?:string) {
  const cases = new Map(review.occurrences.filter(row => row.review?.panel).map(row => [row.location,row]));
  const approved = [...cases.values()].some(row => row.review?.basis === 'approvedMedia');
  const modes = approved ? ['missing','package'] : ['standard','local'];
  const required = new Set<string>();
  for (const [location, row] of cases) for (const engine of ['chromium','webkit']) {
    required.add([location,engine,modes[0]].join('/'));
    if (approved || row.review!.panel!.kind !== 'action') required.add([location,engine,modes[1]].join('/'));
  }
  const scope = approved
    ? 'Release package and failed-response fallbacks, including 14-22, in isolated browsers. Offline responses do not establish public delivery or native client behavior.'
    : 'Standard fallback and reader actions, plus private media on localhost. Offline image checks cover the selected URL. Public delivery and native game behavior are unverified.';
  if (!file) return { verified:false, cases:cases.size, required:required.size, scope };
  const manifest:Manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert(manifest.schema === 1 && manifest.sourceDigest === review.sourceDigest && Array.isArray(manifest.rows),
    'Unexpected player evidence revision');
  const manifestPath = fs.realpathSync(file);
  const root = path.dirname(manifestPath);
  const sources = new Map<string,Artifact>();
  const seen = new Set<string>();
  const outcomes:Record<string,number> = {};
  const rows = manifest.rows.map(entry => {
    const { location, section, index, engine, mode, evidence, observation, kind, target } = entry;
    const source = cases.get(location);
    const expected = source?.review?.panel;
    assert(source && expected && section === location.split(':')[0] && index === source.after.index &&
      kind === expected.kind && target === expected.target, 'Wrong player evidence target at ' + location);
    assert(['chromium','webkit'].includes(engine) && modes.includes(mode) &&
      entry.passed === true && typeof observation === 'string' && observation.trim(), 'Unverified player case ' + location);
    const id = [location,engine,mode].join('/');
    assert(!seen.has(id), 'Duplicate player case ' + id);
    seen.add(id);
    assert(typeof evidence === 'string' && !path.isAbsolute(evidence) && evidence.endsWith('.json'),
      'Expected a relative JSON evidence path');
    const artifact = fs.realpathSync(path.resolve(root, evidence));
    assert(artifact.startsWith(root + path.sep) && artifact !== manifestPath, 'Evidence outside the report');
    if (!sources.has(artifact)) {
      const document:Artifact = JSON.parse(fs.readFileSync(artifact, 'utf8'));
      assert(document.schema === 1 && document.sourceDigest === review.sourceDigest && Array.isArray(document.rows),
        'Unexpected browser result revision');
      if (approved) checkPackage(document);
      sources.set(artifact, document);
    }
    const document = sources.get(artifact)!;
    assert(document.engine === engine && document.mode === mode && Number.isInteger(document.privateRequests) &&
      (mode === 'local' ? document.privateRequests > 0 : document.privateRequests === 0),
    'Unexpected browser or media access ' + id);
    const matches = document.rows.filter(row => row.location === location &&
      row.engine === engine && row.mode === mode);
    const [result] = matches;
    assert(matches.length === 1 && result.target === target && result.index === index && result.path === source.path &&
      result.start === source.after.start && result.lane === source.after.lane &&
      result.section === section && result.kind === kind && result.observation === observation && result.passed === true,
    'Missing or inconsistent browser result ' + id);
    const delivered = mode === 'local' || mode === 'package';
    const behavior = kind === 'action' ? target === 'home' ? 'home' : 'tutorial' :
      kind === 'film' ? delivered ? 'video' : 'caption' :
      delivered ? 'canvas' : expected.fallback === 'procedural' ? 'fracture' : 'image';
    assert.equal(result.behavior, behavior, 'Wrong delivery behavior ' + id);
    if (approved && kind === 'film') {
      const name = storyFilms[target as keyof typeof storyFilms];
      assert(name && document.assets?.some(url => url.endsWith('/videos/' + name + '.json') &&
        url === result.measurement.asset) && (!delivered || result.measurement.blob === true), 'Wrong packaged film ' + id);
    }
    checkMeasurement(result, source);
    const group = [engine,mode,behavior].join('/');
    outcomes[group] = (outcomes[group] ?? 0) + 1;
    return { location, engine, mode, behavior, evidence, observation };
  });
  for (const id of required) assert(seen.has(id), 'Missing player case ' + id);
  return { verified:true, cases:cases.size, required:required.size, outcomes, rows, scope };
}
