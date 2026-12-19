# Application logic

Use the existing feature folders for calculations, typed data access, and models. `hooks/` contains reusable React hooks; `server/` contains database access; `config/` contains site configuration. Keep imports from browser components free of server-only dependencies.

Keep reusable logic independent of its callers. In `replays/`, admission,
cloud requests and the sync queue share the abortable wait in `pause.ts`.
The lower-level clients can pause without importing the queue. The
[DPS calculator](../docs/development/dps-calculator.md#extending-coverage)
follows the same rule for build defaults, statistics and limits.

See the [feature map](../docs/repository-map.md#find-a-feature).
