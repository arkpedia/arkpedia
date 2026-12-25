# Contributing

Please discuss substantial changes in an issue before starting. Keep pull requests
focused and explain the problem, resulting behavior and checks you ran.

## Local development

Use Node.js 26 or later (tested on Node 26 LTS; older Node versions are no longer
supported, and later majors are not tested), then run `npm ci` and `npm run dev`. The development
server loads the published game records; no production credentials are needed for
reference pages or local planners. See [Setup](docs/development/setup.md).

Run the focused tests for your change. `npm run check:local` covers types,
application and Python tests, lint, styles and unused code. See
[Setup](docs/development/setup.md) for prerequisites. For UI changes, follow the
[design system](docs/development/design-system.md) and record the affected
[desktop and mobile journeys](docs/development/ux-review.md) in both themes.

## Pull requests

Branch from `main` and target `main`. Mark the PR ready for **Check** to validate
the merge tree. The [browser policy](docs/development/ci-impact-planning.md)
explains the selected journeys and when the full suite runs. Include results and
remaining gaps in the PR. App releases follow the
[staged Admin process](docs/development/admin-release-queue.md#staged-app-builds).

Use synthetic account fixtures. Do not include real account exports, passwords,
login codes, access tokens, personal data or local environment files in commits,
issues or screenshots. Report security concerns privately using
[the security policy](SECURITY.md).

Game records and media belong in their corresponding
[repositories](docs/repository-map.md). Do not copy generated records or game media
into the application repository.

## Rights

Public visibility does not grant an open-source license. Read
[Code and content rights](RIGHTS.md) before reusing code. Submit only changes you
have the right to share; retain third-party notices and attribution.
