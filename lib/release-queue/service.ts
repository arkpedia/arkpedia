import type { ReleaseGateway } from './github';
import type { ReleaseStore } from './store';
import type { ReleaseCandidate, ReleaseCommand, ReleaseEntry, ReleaseQueueData } from './types';

export class ReleaseConflict extends Error {}

function matchesReview(entry: ReleaseEntry, candidate: ReleaseCandidate) {
  return candidate.source === entry.source && candidate.base === entry.base && candidate.fingerprint === entry.fingerprint;
}

export function releaseQueue(store: ReleaseStore, gateway: ReleaseGateway) {
  async function snapshot(): Promise<ReleaseQueueData> {
    if (gateway.staged) {
      const [entries, ready] = await Promise.all([store.list(), gateway.staged.ready().catch(() => null)]);
      const pending = entries.find(entry => entry.state === 'publishing');
      const readySource = !pending && entries.find(entry => entry.state === 'queued' && entry.version === ready?.version)?.source || null;
      return { entries, previewSource: ready?.source ?? null, readySource, publicationEnabled: true, staged: true };
    }
    const [entries, previewSource] = await Promise.all([
      store.list(), gateway.identity('staging').then(info => info.source).catch(() => null),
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
    return { entries, previewSource, readySource, publicationEnabled: gateway.enabled };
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
      const pending = await published.ready();
      if (!pending || pending.version !== entry.version || pending.source !== entry.source || pending.fingerprint !== entry.fingerprint
        || pending.reviewOrigin !== entry.reviewOrigin) throw new ReleaseConflict('The staged build or its production base changed. Review the current build.');
      if (!await store.start(entry, entry.source, actor)) throw new ReleaseConflict('The draft changed or another release is publishing.');
      try {
        await published.activate(pending.version, pending.previousVersion);
      } catch (error) {
        const current = await store.read(entry.source);
        if (current && gateway.rejected(error)) await store.returnToQueue(current);
        throw Error('Cloudflare did not confirm publication. Check status before retrying.');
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
