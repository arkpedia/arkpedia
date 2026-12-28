import type { ReleaseGateway } from './github';
import type { ReleaseStore } from './store';
import { matchesStagedReview, overtakenReleases, type ReleaseCommand, type ReleaseEntry, type ReleaseQueueData } from './types';

export class ReleaseConflict extends Error {}

export function releaseQueue(store: ReleaseStore, gateway: ReleaseGateway) {
  async function archiveIncludedBuilds(entries: ReleaseEntry[], current: string | undefined, liveSource: string | null): Promise<ReleaseEntry[]> {
    const stale = entries.filter(row => row.source !== current && ['queued', 'needs_review'].includes(row.state));
    if (!stale.length) return entries;
    const archived = overtakenReleases(entries, current);
    const toCheck = stale.filter(row => !archived.has(row.source));
    const candidates = toCheck.slice(0, 8);
    if (candidates.length && liveSource) {
      const included = await Promise.all(candidates.map(async row => {
        const isLive = (source: string) => gateway.includesRelease(source, liveSource).catch(() => false);
        if (await isLive(row.source)) return row.source;
        return row.target && row.target !== row.source && await isLive(row.target) ? row.source : null;
      }));
      for (const source of included) if (source) archived.add(source);
    }
    if (!archived.size) return entries;
    return entries.map(row => archived.has(row.source) ? { ...row, state: 'superseded' } : row);
  }

  async function snapshot(): Promise<ReleaseQueueData> {
    const [entries, liveSource] = await Promise.all([
      store.list(),
      gateway.identity().then(info => info.source).catch(() => null),
    ]);
    const { staged } = gateway;
    const ready = await staged?.ready(entries).catch(() => null);
    const pending = entries.find(entry => entry.state === 'publishing');
    const readySource = !pending && ready
      ? entries.find(entry => entry.state === 'queued' && matchesStagedReview(entry, ready))?.source ?? null
      : null;
    const [visible, build, suggested] = await Promise.all([
      archiveIncludedBuilds(entries, ready?.source, liveSource),
      ready ? undefined : staged?.buildStatus().catch(() => undefined),
      ready && !pending && !readySource ? staged?.suggest?.(ready.source).catch(() => null) ?? null : null,
    ]);
    return { entries: visible, previewSource: ready?.source ?? null, readySource, liveSource, publicationEnabled: !!staged, staged: true, build, suggested };
  }

  async function refresh(entry: ReleaseEntry) {
    if (entry.state !== 'publishing' || !entry.target) return;
    if (entry.version) {
      const deployment = await gateway.staged?.verify(entry);
      if (deployment === 'success') await store.finish(entry);
      else if (deployment === 'failed') await store.needsReview(entry);
      return;
    }
    // Reconcile older in-flight releases without initiating any new deployment.
    const [live, deployment] = await Promise.all([
      gateway.identity().catch(() => null),
      gateway.deployment(entry.target).catch(() => 'pending'),
    ]);
    if (deployment === 'failed') { await store.needsReview(entry); return; }
    if (live?.source === entry.target) {
      if (live.fingerprint !== entry.fingerprint) await store.needsReview(entry);
      else if (deployment === 'success') await store.finish(entry);
      return;
    }
    const main = await gateway.main().catch(() => null);
    if (main && main !== entry.base && main !== entry.target) await store.needsReview(entry);
  }

  async function publish(entry: ReleaseEntry, actor: string) {
    const published = gateway.staged;
    if (!published) throw new ReleaseConflict('Production publication is unavailable.');
    if (entry.state === 'publishing' && entry.version) return refresh(entry);
    if (entry.state !== 'queued' || !entry.version) throw new ReleaseConflict('Queue the checked version for review.');
    const pending = await published.ready([entry]);
    if (!pending || !matchesStagedReview(entry, pending)) {
      throw new ReleaseConflict('The staged build or its production base changed. Review the current build.');
    }
    if (!await store.start(entry, entry.source, actor)) throw new ReleaseConflict('The draft changed or another release is publishing.');
    try {
      await published.activate(pending.version, pending.previousVersion);
    } catch (error) {
      if (gateway.rejected(error)) {
        const current = await store.read(entry.source);
        if (current) await store.returnToQueue(current);
        throw new ReleaseConflict('Cloudflare rejected the deployment. Review the current build before retrying.');
      }
      // The deployment may have reached Cloudflare before we lost its response.
      // Keep the saved intent and verify the active version without sending it again.
    }
    const current = await store.read(entry.source);
    if (current) await refresh(current).catch(() => undefined);
  }

  async function run(command: ReleaseCommand, actor: string) {
    if (command.action === 'queue') {
      if (!gateway.staged) throw new ReleaseConflict('Production publication is unavailable.');
      const candidate = await gateway.staged.review(command.pullRequest, command.paths);
      await store.queue(candidate, actor);
      return snapshot();
    }
    const entry = await store.read(command.source);
    if (!entry || command.revision !== entry.revision) throw new ReleaseConflict('This release changed. Refresh before continuing.');
    if (command.action === 'save-note') {
      if (!await store.saveNote(entry, command.note, actor)) throw new ReleaseConflict('The release note can only be edited while queued.');
    } else if (command.action === 'publish') await publish(entry, actor);
    else await refresh(entry);
    return snapshot();
  }

  return { snapshot, run };
}
