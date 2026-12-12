# Account-import relay domains

Production and Preview both use `wss://preview-relay.arkpedia.net/wisp/`, configured
in [config/relay.json](../../config/relay.json). Despite its historical name, this
custom hostname serves both sites through the same `arkpedia-relay` Cloudflare Worker.
The browser keeps one route for the entire import.

The [relay repository](https://github.com/arkpedia/arkpedia-relay) owns the Worker,
site-origin and destination policies, and deployment probes. Verify each site's
configured endpoint with its own origin. Use the relay's synthetic probe for
verification without sending account credentials.

See [account-import transport](account-import-transport.md#relay-hostname)
for the custom hostname and [Vercel retirement](vercel-retirement.md) for hosting
history and application recovery.
