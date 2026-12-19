import { retainRelaySession } from '@/lib/account-import/relay';
import { ReplayRequestError, type ReplaySession, type ServerId } from '@/lib/account-import/yostar';
import { replayCloud } from './cloud';
import { namespaceFor, type StageMarker } from './model';
import { requestReplayPermit } from './permit';
import { cooldownKey, REPLAY_LOCK, replayRetrySeconds, syncReplays, type QueueOptions } from './queue';
import { countReplays, readReplays, removeReplay, saveReplay } from './store';

interface RunOptions extends Pick<QueueOptions, 'check' | 'progress' | 'signal' | 'forceStage'> {
  owner: string | null;
  waiting: (position?: number) => void;
}

/**
 * Only the sign-in dialog needs the relay, ZIP decoder and replay storage. Give
 * the site-wide provider a continuation it can run after that dialog closes,
 * without another chunk request between the game import and the first download.
 */
export function createReplayImport(session: ReplaySession, markers: StageMarker[], server: ServerId) {
  const namespace = namespaceFor(server, session.uid);
  return {
    info: { namespace, server, available: markers.filter(marker => marker.hasReplay).length },
    cooldownKey: cooldownKey(namespace),
    hasStage: (id: string) => markers.some(marker => marker.stageId === id && marker.hasReplay),
    count: () => countReplays(namespace),
    retrySeconds: replayRetrySeconds,
    needsLogin: (error: unknown) => error instanceof ReplayRequestError && error.reconnect,
    async run({ owner, waiting, signal, ...options }: RunOptions) {
      const release = retainRelaySession();
      try {
        return await navigator.locks.request(REPLAY_LOCK, { ifAvailable: true }, lock => {
          if (!lock) throw new Error('Another tab is importing game data. Wait for it to finish.');
          return syncReplays({
            ...options, namespace, markers, session, signal,
            permit: () => requestReplayPermit(signal, waiting),
            store: { read: readReplays, save: saveReplay, remove: removeReplay },
            cloud: owner ? replayCloud(owner, namespace, signal) : undefined,
          });
        });
      } finally {
        release();
      }
    },
  };
}

export type ReplayImport = ReturnType<typeof createReplayImport>;
