import { type VideoRow, type VideoTarget, type VideoValue } from '@/lib/dashboard/videoPlacements';

import { placementChanges, VideoChangeError } from '@/lib/dashboard/videoPlacementChange';

const targets: VideoTarget[] = [
  { id: 'community', scope: 'community', label: 'YouTube / Community' },
  { id: 'operator:char_350_surtr', scope: 'operator', label: 'Surtr' },
  { id: 'operator:char_293_thorns', scope: 'operator', label: 'Thorns' },
  { id: 'ccb:1:crisis_v2_01-03', scope: 'ccb', label: 'CCB #1 · Federal Prison' },
  { id: 'ccb:4:crisis_v2_01-03_b', scope: 'ccb', label: 'CCB #4 · Federal Prison' },
  { id: 'hcm:1:level_recalrune_01-01', scope: 'hcm', label: 'HCM #1 · 7-18 · Death of a Patriot' },
  { id: 'event:Ato', scope: 'event', label: 'Ato' },
];
export function createVideoPlacementsDemo() {
  const rows = new Map<string, Map<string, VideoRow>>(targets.map(target => [target.id, new Map()]));
  const seed = (target: string, value: VideoValue) => rows.get(target)!.set(value.videoId, { ...value, revision: 0, customized: false, removed: false });
  seed('community', { videoId: 'zr5CyrJvnq8', title: 'The Era of Casters', creator: 'pard', kind: 'clears', startSeconds: 0 });
  seed(targets[3].id, { videoId: 'H3wLNgO_9UM', title: 'Federal Prison 200 Score', creator: 'KyoStinV', kind: 'guides', startSeconds: 0 });
  seed(targets[5].id, { videoId: 'fpMt0XkR1Sk', title: '7-18 Trimmed Medal Easy Guide', creator: 'Eckogen', kind: 'guides', startSeconds: 0 });
  return (url: URL, init?: RequestInit) => {
    if (init?.method !== 'POST') {
      const id = url.searchParams.get('target');
      if (!id) return Response.json({ targets });
      const target = targets.find(t => t.id === id);
      return target ? Response.json({ target, rows: Array.from(rows.get(id)!.values()) }) : Response.json({ error: 'Unknown placement.' }, { status: 404 });
    }
    const body = JSON.parse(String(init.body));
    const document = (id: string) => {
      const target = targets.find(t => t.id === id);
      return target && { target, rows: [...rows.get(id)!.values()] };
    };
    const source = document(body.target);
    const destination = body.action === 'move' ? document(body.destination) : source;
    if (!source || !destination) return Response.json({ error: 'Unknown placement.' }, { status: 400 });
    try {
      for (const write of placementChanges(body, source, destination)) {
        rows.get(write.target)!.set(write.value.videoId, {
          ...write.value, removed: write.removed, customized: true, revision: write.revision + 1,
        });
      }
      return Response.json({ saved: true, pending: [] });
    } catch (error) {
      if (error instanceof VideoChangeError) return Response.json({ error: error.message }, { status: error.status });
      throw error;
    }
  };
}
