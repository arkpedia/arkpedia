// OpenNext 1.20.16 leaves a timeout alive after a refresh and restores completed
// retries from SQLite on every cold start. Waiters can also start duplicate work
// after the queue fills. Both production and Preview compile this module.
// Recheck these fixes against upstream when upgrading OpenNext.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const timeout = [
  [
    '        let response;\n        try {',
    `        let response;
        const timeoutController = new AbortController();
        const timeout = setTimeout(() => timeoutController.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")), this.revalidationTimeout);
        try {`,
  ],
  [
    `                // This one is kind of problematic, it will always show the wall time of the revalidation to \`this.revalidationTimeout\`
                signal: AbortSignal.timeout(this.revalidationTimeout),`,
    '                signal: timeoutController.signal,',
  ],
  [
    '        finally {\n            this.ongoingRevalidations.delete(msg.MessageDeduplicationId);',
    '        finally {\n            clearTimeout(timeout);\n            this.ongoingRevalidations.delete(msg.MessageDeduplicationId);',
  ],
];

const retries = [
  // Success, terminal HTTP failures and exhaustion all use the same cleanup.
  // Ordinary successes must not incur a SQLite write to delete a nonexistent retry.
  ['this.routeInFailedState.delete(msg.MessageDeduplicationId);', 'this.finishRetry(msg.MessageDeduplicationId);', 4],
  ['    async alarm() {', `    finishRetry(id) {
        if (!this.routeInFailedState.has(id))
            return;
        if (!this.disableSQLite)
            this.sql.exec("DELETE FROM failed_state WHERE id = ? AND buildId = ?", id, process.env.__OPEN_NEXT_BUILD_ID);
        this.routeInFailedState.delete(id);
    }
    async alarm() {`],
  // A successful alarm may leave other pages waiting for a later retry.
  ['            await this.executeRevalidation(event.msg);\n        }', `            await this.executeRevalidation(event.msg);
        }
        if (this.routeInFailedState.size)
            await this.addAlarm();`],
  // Only an identical message can cover this waiter. The upstream sync table
  // records a route's completion time, not which queued version was rendered.
  ['                await Promise.race(ongoingRevalidations);\n            }\n        }', `                await Promise.race(ongoingRevalidations);
                if (this.ongoingRevalidations.has(msg.MessageDeduplicationId) || this.routeInFailedState.has(msg.MessageDeduplicationId))
                    return;
            }
        }`],
];

// A REVALIDATED response can precede, or outlive, a failed cache write.
// Suppress old regional copies briefly. If the same R2 generation remains
// stale after a minute, a later visit can retry even after a cold start.
const recentSuccess = [
  ['Math.round(msg.MessageBody.lastModified / 1000)', 'Math.max(Math.round(msg.MessageBody.lastModified / 1000), Math.floor(Date.now() / 1000) - 60)'],
];

function applyGroup(source, replacements) {
  const count = part => source.split(part).length - 1;
  if (replacements.every(([, after, n = 1]) => count(after) === n)) return source;
  if (!replacements.every(([before, , n = 1]) => count(before) === n)) {
    throw new Error('OpenNext queue patch no longer matches; review the upstream queue before building');
  }
  return replacements.reduce((result, [before, after]) => result.replaceAll(before, after), source);
}

export function patchQueueSource(source) {
  // Also support a local install with only the earlier timeout fix applied.
  return applyGroup(applyGroup(applyGroup(source, timeout), retries), recentSuccess);
}

function main() {
  const require = createRequire(import.meta.url);
  const entry = require.resolve('@opennextjs/cloudflare');
  const { version } = JSON.parse(readFileSync(resolve(dirname(entry), '../../package.json'), 'utf8'));
  if (version !== '1.20.16') throw new Error(`Review the queue patch for OpenNext ${version}`);
  const file = require.resolve('@opennextjs/cloudflare/durable-objects/queue');
  const source = readFileSync(file, 'utf8');
  const patched = patchQueueSource(source);
  if (patched !== source) writeFileSync(file, patched);
  console.log('OpenNext queue timeout and retry cleanup verified');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
