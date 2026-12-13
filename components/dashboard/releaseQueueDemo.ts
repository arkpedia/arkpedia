import type { ReleaseQueueClient } from './releaseQueueClient';
import type { ReleaseQueueData } from '@/lib/release-queue/types';

export const releaseQueueDemoKey = 'arkpedia:release-queue-demo-v2';
const source = 'a'.repeat(40);
const sample: ReleaseQueueData = {
  entries: [{
    source, base: 'b'.repeat(40), fingerprint: 'c'.repeat(64), pullRequest: 172,
    title: 'Sample planner and schedule update', paths: ['/pull-planner', '/schedule'],
    note: null, state: 'queued', target: null, revision: 1,
    version: '510147a0-207c-46f8-9e97-e1bdb11bd61f',
  }, ...(['needs_review', 'published', 'superseded'] as const).map((state, index) => ({
    source: (index + 1).toString().repeat(40), base: 'b'.repeat(40), fingerprint: 'c'.repeat(64), pullRequest: 170 + index,
    title: ['Schedule artwork changes', 'Skin Planner shop dates', 'Earlier Skin Planner build'][index],
    paths: [index ? '/skin-planner' : '/schedule'], note: null, target: null, revision: 1, state,
  }))],
  previewSource: source,
  readySource: source,
  publicationEnabled: true,
  staged: true,
};

function readDemo(): ReleaseQueueData {
  try {
    const data: ReleaseQueueData = JSON.parse(sessionStorage.getItem(releaseQueueDemoKey) ?? 'null') ?? sample;
    return { ...data, readySource: data.previewSource, entries: data.entries.map(entry => ({ ...entry, reviewOrigin: location.origin })) };
  }
  catch { return sample; }
}

export const releaseQueueDemo: ReleaseQueueClient = {
  async load() { return readDemo(); },
  async send(command) {
    const data = readDemo();
    if (command.action === 'queue') {
      if (data.entries.some(entry => entry.pullRequest === command.pullRequest)) {
        throw Error('That sample PR is already queued. Choose a different number.');
      }
      const previewSource = command.pullRequest.toString(16).padStart(40, '0');
      const next: ReleaseQueueData = { ...data, previewSource, readySource: previewSource, entries: [{
        ...sample.entries[0], source: previewSource, pullRequest: command.pullRequest,
        title: `Sample release #${command.pullRequest}`, paths: command.paths,
      }, ...data.entries] };
      sessionStorage.setItem(releaseQueueDemoKey, JSON.stringify(next));
      return next;
    }
    const row = data.entries.find(entry => entry.source === command.source && entry.revision === command.revision);
    if (!row) throw Error('Refresh the demo queue.');
    const next: ReleaseQueueData = { ...data, entries: data.entries.map(entry => {
      if (entry.source !== row.source) return entry;
      const revision = entry.revision + 1;
      if (command.action === 'save-note' && entry.state === 'queued') return { ...entry, revision, note: command.note };
      if (command.action === 'publish' && entry.state === 'queued') return { ...entry, revision, state: 'publishing' };
      if (command.action === 'refresh' && entry.state === 'publishing') return { ...entry, revision, state: 'published' };
      return entry;
    }) };
    sessionStorage.setItem(releaseQueueDemoKey, JSON.stringify(next));
    return next;
  },
};
