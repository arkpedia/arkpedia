# How Arkpedia works

Arkpedia's public app runs on Cloudflare Workers through OpenNext. [Staged Admin Releases](development/admin-release-queue.md#staged-app-builds)
activate checked versions on `www.arkpedia.net`. Each staged version has a private review
copy on `release-review-arkpedia` with a separate cache and queue.

## Application and page registration

Next routes live in `pages/`. Each page's adjacent `.route.json` declares its release,
sitemap, navigation and request clock policy. The app, release tools and route tests
read the same page declarations. Routes compose feature UI from
`components/` and calculations from `lib/`. Components import their own layout
modules. Shared global styles load through `pages/_app.tsx`.
See the [repository map](repository-map.md) and [design system](development/design-system.md).

## Content and artwork

The nightly Arkpedia Data import prepares upstream records on `imports` at pinned
revisions. The app compiles those records with the commit serving production.
A release pins its compiler, records and asset revisions. After publication checks
pass, Arkpedia Data moves `live/current.json` to that immutable release. Page data
can update independently of the application deployment.

The image, skin, voice, SD and L2D repositories own their media. The release pins
their revisions, and the asset delivery layer serves them from Cloudflare. See
[runtime content](development/runtime-content.md) and the [repository map](repository-map.md).

## Accounts and delivery

The edge Worker forwards requests to the site Worker. Shared HTML caching is an
explicit policy for eligible public routes. The site reads the release for page
data and uses D1 for account and community writes. Private review copies have
no D1 database, production credentials or sign-in. The account-import relay is a
separate service for game-server requests. See [Cloud accounts](development/cloud-accounts.md)
and [account import transport](development/account-import-transport.md).

## Release and recovery

The [Check policy](development/ci-impact-planning.md) validates the proposed merge
tree. The `main` push Check can reuse verified evidence for that exact tree.
[Release execution](development/release-execution.md) covers staging, maintainer
publication and verification on www. Cloudflare version
recovery restores code while retaining stored user data. See
[Vercel hosting retirement](development/vercel-retirement.md) for the recovery path and
the [October 2026 architecture snapshot](archive/architecture-2026-10-25.md) for migration history.
