import fs from 'node:fs';
import os from 'node:os';
import { defineConfig, devices } from '@playwright/test';
import { nameStalledRequests } from './tests/browser/stalledRequests';

/* The media maps the site was built with (scripts/build/load-media-delivery.mjs), as
   next.config.js hands them to the build: a spec that works out an asset's address itself
   (contentUrl, in chibi.spec.ts) then reaches the file the page asks for. Without them it
   named the pinned revision as it stands, which a native revision may not hold. The config
   runs in every worker, so each one has them before a spec imports lib/assets/assetUrl.ts. */
if (!process.env.ARKPEDIA_BUNDLED_MEDIA_DELIVERY && fs.existsSync('.cache/native-media-delivery.json')) {
  process.env.ARKPEDIA_BUNDLED_MEDIA_DELIVERY = fs.readFileSync('.cache/native-media-delivery.json', 'utf8');
}

/* r11: the checks that need every census page at both widths, which run in two projects. */
const AFTER_CENSUS = /layout-census-after\.spec\.ts$/;

if (process.env.CI) nameStalledRequests();

export default defineConfig({
  testDir: './tests/browser',
  timeout: 30000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  /* Browsers in parallel (r11): one per two CPUs, at least two and at most three, and one
     per 2 GB of memory. Measured in a Linux container, the whole suite took 843s on one
     worker and 530s on two with 2 CPUs, and 414s on two with 4; it passed at four workers
     on 4 CPUs too. So two on a 2- or 4-vCPU runner (GitHub's hosted one, where Dependabot's
     pull requests run under a 20-minute limit), three on the NAS, and one on a machine with
     under 4 GB (the VPS), as before. Each spec file keeps its tests in one worker, in order;
     the layout census, a third of the suite, spreads its pages over all of them
     (layout-census.spec.ts). PW_WORKERS=1 runs the suite serially. */
  workers: Number(process.env.PW_WORKERS) || Math.max(1, Math.min(3, Math.max(2, Math.floor(os.availableParallelism() / 2)), Math.floor(os.totalmem() / 2 ** 31))),
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3192', trace: 'off', screenshot: process.env.CI ? 'only-on-failure' : 'off', video: 'off',
    // Ordinary feature journeys use a returning reader who declined optional
    // services. First-visit/privacy specs explicitly request empty browser storage.
    // Storage state applies once, so clearing/reload tests still test real removal.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:3192', localStorage: [
      { name: 'arkpedia:privacy:v1', value: JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }) },
    ] }] },
  },
  projects: [
    { name: 'desktop', testIgnore: AFTER_CENSUS, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', testIgnore: AFTER_CENSUS, use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
    // After both (so it runs with the whole suite; `layout-census.spec` alone leaves it out):
    // the stale stack-align check reads what every census page load wrote.
    { name: 'after-census', testMatch: AFTER_CENSUS, dependencies: ['desktop', 'mobile'] },
  ],
  webServer: process.env.ARKPEDIA_BROWSER_COMPLETION_ONLY === '1' ? undefined : {
    command: 'npm run start -- -p 3192',
    // The same checked-in feed check.yml's Build step prerenders the community pages from
    // (lib/music/youtubeFeedsServer.ts), for their regenerations during a run: build with it
    // too, or /community shows whatever the live feeds had.
    env: { ARKPEDIA_PLANNER_REVIEW: '1', ARKPEDIA_CONTENT_DISABLED: '1', ARKPEDIA_YOUTUBE_FEED_FIXTURE: 'tests/fixtures/youtube-feeds.xml' },
    url: 'http://127.0.0.1:3192',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
