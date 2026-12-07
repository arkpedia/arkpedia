import type { ReleaseGateway } from './github';
import type { ReleaseStore } from './store';
import { matchesStagedReview, type ReleaseCandidate, type ReleaseCommand, type ReleaseEntry, type ReleaseQueueData } from './types';

export class ReleaseConflict extends Error {}

function matchesReview(entry: ReleaseEntry, candidate: ReleaseCandidate) {
  return candidate.source === entry.source && candidate.base === entry.base && candidate.fingerprint === entry.fingerprint;
}

export function releaseQueue(store: ReleaseStore, gateway: ReleaseGateway) {
  async function archiveIncludedBuilds(entries: ReleaseEntry[], current?: string, liveSource?: string | null): Promise<ReleaseEntry[]> {
    const stale = entries.filter(row => row.source !== current && ['queued', 'needs_review'].includes(row.state));
    if (!stale.length) return entries;
    const latestPublishedAt = entries.reduce<number | null>(
      (latest, row) => row.state === 'published' && typeof row.updatedAt === 'number'
        ? (latest === null ? row.updatedAt : Math.max(latest, row.updatedAt))
        : latest,
      null,
    );
    const archived = new Set<string>();
    const toCheck: ReleaseEntry[] = [];
    for (const row of stale) {
      if ((gateway.staged && !row.version) || (latestPublishedAt !== null && typeof row.updatedAt === 'number' && row.updatedAt < latestPublishedAt)) {
        archived.add(row.source);
      } else {
        toCheck.push(row);
      }
    }
    const candidates = toCheck.slice(0, 8);
    if (candidates.length) {
      const resolvedLive = liveSource !== undefined
        ? liveSource
        : await gateway.identity('production').then(info => info.source).catch(() => null);
      if (resolvedLive) {
        const included = await Promise.all(candidates.map(async row => {
          const isLive = (source: string) => gateway.includesRelease(source, resolvedLive).catch(() => false);
          if (await isLive(row.source)) return row.source;
          return row.target && row.target !== row.source && await isLive(row.target) ? row.source : null;
        }));
        for (const source of included) if (source) archived.add(source);
      }
    }
    if (!archived.size) return entries;
    return entries.map(row => archived.has(row.source) ? { ...row, state: 'superseded' } : row);
  }

  async function snapshot(): Promise<ReleaseQueueData> {
    if (gateway.staged) {
      const [entries, liveSource] = await Promise.all([
        store.list(),
        gateway.identity('production').then(info => info.source).catch(() => null),
      ]);
      const ready = await gateway.staged.ready(entries).catch(() => null);
      const pending = entries.find(entry => entry.state === 'publishing');
      const readySource = !pending && ready
        ? entries.find(entry => entry.state === 'queued' && matchesStagedReview(entry, ready))?.source ?? null
        : null;
      const shouldSuggest = Boolean(ready && !pending && readySource === null);
      const [visible, build, suggested] = await Promise.all([
        archiveIncludedBuilds(entries, ready?.source, liveSource),
        ready ? undefined : gateway.staged.buildStatus().catch(() => undefined),
        shouldSuggest ? (gateway.staged.suggest?.(ready!.source).catch(() => null) ?? null) : null,
      ]);
      return { entries: visible, previewSource: ready?.source ?? null, readySource, liveSource, publicationEnabled: true, staged: true, build, suggested };
    }
    const [entries, previewSource, liveSource] = await Promise.all([
      store.list(),
      gateway.identity('staging').then(info => info.source).catch(() => null),
      gateway.identity('production').then(info => info.source).catch(() => null),
    ]);
    const active = entries.find(entry => entry.state === 'publishing');
    const current = gateway.enabled && (active ?? entries.find(entry => entry.source === previewSource && entry.state === 'queued'));
    let readySource: string | null = null;
    if (current && current.source === previewSource) {
      const review = await gateway.review(current.pullRequest, current.paths).catch(() => null);
      if (review?.reusableCheck && matchesReview(current, review.candidate) && (!current.target || current.target === review.target)) {
        readySource = current.source;
      }
    }
    return { entries, previewSource, readySource, liveSource, publicationEnabled: gateway.enabled };
  }

  async function refresh(entry: ReleaseEntry) {
    if (entry.state !== 'publishing' || !entry.target) return;
    if (entry.version) {
      const deployment = await gateway.staged?.verify(entry);
      if (deployment === 'success') await store.finish(entry);
      else if (deployment === 'failed') await store.needsReview(entry);
      return;
    }
    const [live, deployment] = await Promise.all([
      gateway.identity('production').catch(() => null),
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
    if (!gateway.enabled) throw new ReleaseConflict('Production publication is unavailable.');
    if (gateway.staged) {
      const published = gateway.staged;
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
      return;
    }
    if (entry.state !== 'queued' && entry.state !== 'publishing') throw new ReleaseConflict('This release needs a fresh Preview.');
    if (entry.state === 'publishing' && await gateway.main() !== entry.base) {
      await refresh(entry);
      return;
    }
    const { candidate, target, reusableCheck } = await gateway.review(entry.pullRequest, entry.paths);
    if (!matchesReview(entry, candidate) ||
        (entry.target && entry.target !== target)) throw new ReleaseConflict('The reviewed Preview or its base changed. Queue the current build again.');
    if (!reusableCheck) throw new ReleaseConflict('The current build needs a reusable Check before it can publish.');
    // Commit intent before mutating GitHub. Retrying a lost response uses the
    // same immutable target without a forced update, so it cannot replace main.
    if (entry.state === 'queued' && !await store.start(entry, target, actor)) {
      throw new ReleaseConflict('The draft changed or another release is publishing. Refresh and try again.');
    }
    try {
      await gateway.advance(target);
    } catch (error) {
      const current = await store.read(entry.source);
      if (current && gateway.rejected(error)) {
        const main = await gateway.main().catch(() => null);
        if (main === entry.base) await store.returnToQueue(current);
        else if (main && main !== target) await store.needsReview(current);
      }
      throw Error('GitHub did not confirm publication. Check status before retrying.');
    }
  }

  async function run(command: ReleaseCommand, actor: string) {
    if (command.action === 'queue') {
      const candidate = gateway.staged ? await gateway.staged.review(command.pullRequest, command.paths)
        : (await gateway.review(command.pullRequest, command.paths)).candidate;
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
