import { createHash } from "node:crypto";
import queueCache from "@opennextjs/cloudflare/overrides/queue/queue-cache";

type Queue = Parameters<typeof queueCache>[0];

/** One Pages entry holds both the operator's HTML and its Next data. OpenNext
 * rewrites both requests to the same URL before queuing a HEAD, but its ID
 * also includes the response ETag, which differs between the two bodies. */
export function pageRefreshQueue(queue: Queue): Queue {
  const cached = queueCache(queue, { regionalCacheTtlSec: 5, waitForQueueAck: true });
  return {
    name: cached.name,
    send(message) {
      const { host, url, lastModified } = message.MessageBody;
      const build = process.env.OPEN_NEXT_BUILD_ID;
      // Keep upstream IDs without a reliable generation (0 = unknown, 1 = invalidated).
      if (!build || !host || !/^\/operators\/[^/?#]+$/.test(url) || !Number.isSafeInteger(lastModified) || lastModified <= 1) {
        return cached.send(message);
      }
      // Both the regional acknowledgement and the Durable Object lock use this ID.
      const identity = JSON.stringify([build, host, message.MessageGroupId, url, lastModified]);
      return cached.send({ ...message, MessageDeduplicationId: createHash("sha256").update(identity).digest("hex") });
    },
  };
}
