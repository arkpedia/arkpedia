import type { D1Database } from '@cloudflare/workers-types';
import { communityOperators } from '../community/catalogues';
import { loadRelease, readPublishedContentPageProps } from '../content/release';
import { readCcbCatalogue, readCcbManifest } from '../content/shippedTable';
import { stageVideoSource } from '../ccb/stageVideoSource';
import type { BattleplanData, BattleplanManifest } from '../ccb/types';
import { stageVideoTargets, type StageVideoTarget } from '../ccb/videoTargets';
import { eventVideoSource } from '../events/eventVideoSource';
import type { EventVideo } from '../events/eventVideos';
import { communityVideoSource } from '../music/communityVideoSource';
import { discoveryVideoTopic } from '../music/youtubeDiscovery';
import type { YouTubeVideo } from '../music/youtube';
import { operatorHref } from '../operators/operatorHref';
import type { Operator } from '../operators/operatorTypes';
import { applyGuideEdits } from './operatorGuide';
import { readGuideEdits } from './operatorGuideStore';
import { readVideoEdits, readVideoOrder } from './videoPlacementStore';
import { applyVideoOrder, parseVideoLink, type VideoDocument, type VideoRow, type VideoTarget, type VideoValue } from './videoPlacements';

interface CatalogTarget extends VideoTarget { path: string; stage?: StageVideoTarget }

async function eventTargets(): Promise<CatalogTarget[]> {
  const release = await loadRelease();
  let names: string[];
  if (release) {
    names = Object.keys(release.manifest.pages).filter(path => /^\/events\/[^/]+$/.test(path))
      .map(path => decodeURIComponent(path.slice('/events/'.length)));
  } else {
    if (process.env.ARKPEDIA_WORKER === '1') throw new Error('Published event catalogue unavailable');
    const { loadAllEventYears } = await import('../events/loadEventsData');
    names = (loadAllEventYears() as {name: string}[]).map(row => row.name);
  }
  return [...new Set(names)].map(name => ({ id: 'event:' + name, label: name, scope: 'event', path: '/events/' + encodeURIComponent(name) }));
}

async function operatorTargets(): Promise<CatalogTarget[]> {
  const operators = await communityOperators();
  return operators.flatMap(op => op.charIds[0] ? [{
    id: 'operator:' + op.charIds[0], label: op.name, scope: 'operator' as const, path: operatorHref(op.name, null),
  }] : []);
}

async function battleplanTargets(): Promise<CatalogTarget[]> {
  const manifest = await readCcbManifest<BattleplanManifest & {videoStages?: StageVideoTarget[]}>();
  // Older deployed manifests already name the complete, versioned stage catalogues.
  let stages = manifest.videoStages;
  if (!stages) {
    if (!manifest.matrixCatalogueUrl) throw new Error('HCM catalogue unavailable');
    const [ccb, hcm] = await Promise.all([readCcbCatalogue<BattleplanData>(manifest.catalogueUrl), readCcbCatalogue<BattleplanData>(manifest.matrixCatalogueUrl)]);
    stages = stageVideoTargets(ccb, hcm);
  }
  return stages.map(stage => ({ ...stage, stage, path: '/game-modes/' + stage.scope }));
}

const communityTarget: CatalogTarget = { id: 'community', label: 'Community videos', scope: 'community', path: '/community/videos' };
export async function videoTargetCatalog() {
  const results = await Promise.allSettled([operatorTargets(), eventTargets(), battleplanTargets()]);
  const groups = ['Operator guides', 'Event videos', 'CCB and HCM stages'];
  return {
    targets: [communityTarget, ...results.flatMap(result => result.status === 'fulfilled' ? result.value : [])],
    unavailable: groups.filter((_, i) => results[i].status === 'rejected'),
  };
}

export async function findVideoTarget(id: unknown): Promise<CatalogTarget | undefined> {
  if (id === 'community') return communityTarget;
  if (typeof id !== 'string' || id.length > 300) return undefined;
  const scope = id.split(':', 1)[0];
  const targets = scope === 'operator' ? await operatorTargets() : scope === 'event' ? await eventTargets()
    : scope === 'ccb' || scope === 'hcm' ? await battleplanTargets() : [];
  return targets.find(t => t.id === id);
}

export function publicTarget({ id, scope, label, path }: CatalogTarget): VideoTarget { return { id, scope, label, path }; }

function fromYoutube(video: YouTubeVideo, kind: string): VideoValue {
  return { videoId: video.videoId, title: video.title, creator: video.channelLabel, kind,
    startSeconds: parseVideoLink(video.url)?.startSeconds ?? 0 };
}

async function videoSource(target: CatalogTarget, db: D1Database): Promise<VideoValue[]> {
  if (target.scope === 'community') return (await communityVideoSource()).map(video => fromYoutube(video, discoveryVideoTopic(video)));
  if (target.stage) {
    const { videos, complete } = await stageVideoSource(target.stage.stageId, target.stage.query);
    if (!complete) throw new Error('Stage catalogue unavailable');
    return videos.map(row => fromYoutube(row.video, row.kind));
  }
  if (target.scope === 'event') {
    const page = await readPublishedContentPageProps<{ videos?: EventVideo[] }>(target.path);
    const videos = await eventVideoSource(target.label, page?.videos);
    return videos.filter(v => v.platform !== 'bilibili' && parseVideoLink(v.videoId)).map(v => ({
      videoId: v.videoId, title: v.title, creator: '', kind: v.kind, startSeconds: v.url ? parseVideoLink(v.url)?.startSeconds ?? 0 : 0,
    }));
  }

  let operator = (await readPublishedContentPageProps<{operator: Operator}>(target.path))?.operator;
  if (!operator && process.env.ARKPEDIA_WORKER !== '1') operator = (await import('../operators/operators')).getOperatorByName(target.label);
  if (!operator?.internalName || 'operator:' + operator.internalName !== target.id) throw new Error('Operator record unavailable');
  const op = applyGuideEdits(operator, await readGuideEdits(db, operator.internalName));
  return (op.guides ?? []).map(g => ({
    videoId: g.videoId, title: g.editorialCaption?.label || g.label || op.name + ' guide',
    creator: g.editorialCaption?.creator || g.creator || '', kind: 'guides', startSeconds: 0,
  }));
}

export async function videoDocument(target: CatalogTarget, db: D1Database): Promise<VideoDocument> {
  const [base, edits, order] = await Promise.all([videoSource(target, db), readVideoEdits(db, target.id), readVideoOrder(db, target.id)]);
  const editById = new Map(edits.map(edit => [edit.value.videoId, edit]));
  const known = new Set<string>();
  const baseRows: VideoRow[] = [];
  for (const value of base) {
    if (known.has(value.videoId)) continue;
    known.add(value.videoId);
    const edit = editById.get(value.videoId);
    baseRows.push(edit
      ? { ...edit.value, revision: edit.revision, customized: true, removed: edit.removed, imported: true }
      : { ...value, revision: 0, customized: false, removed: false, imported: true });
  }
  const additions: VideoRow[] = edits
    .filter(edit => !known.has(edit.value.videoId))
    .map(edit => ({ ...edit.value, revision: edit.revision, customized: true, removed: edit.removed, imported: false }));
  const combined = [...additions, ...baseRows];
  const active = applyVideoOrder(combined.filter(row => !row.removed), order?.videoIds, row => row.videoId);
  const removed = combined.filter(row => row.removed);
  return { target: publicTarget(target), rows: [...active, ...removed], orderRevision: order?.revision ?? 0 };
}
