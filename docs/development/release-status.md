# Consolidated release status

Run `npm run release:status` with Node 26 and an authenticated GitHub CLI for a
read-only snapshot of www. Add `-- --json` for machine-readable results.
The **Release status** workflow also runs on manual dispatch or completion of
**Release production**. Run the report after [Admin publication](release-execution.md)
to check the result directly.

## Reading the report

- **Served commit / branch tip** lists the build readers receive first. Compare
  it with the intended release. The tip can differ after a docs-only merge or
  while a checked version awaits publication.
- **Live checks** verify a clean build identity, channel and schema, pointer and
  manifest integrity. **HTTP smoke** checks the expected Next page on `/`,
  `/schedule`, `/story` and `/base`, including error pages returned with HTTP 200.
- **Content** identifies the published release. A page may still show an older
  release until revalidation. Verify the affected [reader journey](ux-review.md).
- **CI evidence** lists matching Check, Release production and Workers Builds
  results for the served commit when available. Investigate missing or pending
  evidence separately before reporting the intended release complete.

Unhealthy builds, invalid content, failed page probes, missing GitHub access or
failed, cancelled, timed-out or action-required CI results return exit code 1.
A branch tip difference alone is allowed.

The report reads `config/production.json`, `config/content-channels.json` and
`config/release-status.json`. Keep them aligned with the live readers and routes.
