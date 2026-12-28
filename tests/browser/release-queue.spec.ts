import { expect, test } from '@playwright/test';
import type { ReleaseCommand, ReleaseEntry } from '@/lib/release-queue/types';
import { offlineEventsDemo } from '@/components/dashboard/offlineEventsDemo';
import { adminNotices as announced, openAdmin } from './admin-shell';
import { waitForHydration } from './census-routes';
import { setTheme } from './overlay-checks';

const stagedBuild = {
  version: '510147a0-207c-46f8-9e97-e1bdb11bd61f',
  reviewOrigin: 'https://immutable-release-review-arkpedia.cloudflare-1ff.workers.dev',
};

test('the private Admin demo reviews local pages and simulates publication without dashboard requests', async ({ page }) => {
  // A production build returns 404 here. Supply only the private Worker's page data,
  // leaving the real demo, its links and its browser-local release client in place.
  await page.route('**/_next/data/**/admin-preview.json*', route => route.fulfill({ json: { pageProps: {}, __N_SSP: true } }));
  const requests: string[] = [];
  await page.route('**/api/dashboard/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/game-modes');
  await waitForHydration(page, 15_000);
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/admin-preview?tab=releases'));
  const details = page.getByRole('region', { name: 'Release details' });
  const origin = new URL(page.url()).origin;
  for (const theme of ['dark', 'light'] as const) {
    await setTheme(page, theme);
    await expect(page.locator('a[aria-label="Open live site"]')).toHaveAttribute('href', origin);
    for (const path of ['/pull-planner', '/schedule']) {
      await expect(details.getByRole('link', { name: 'Review ' + path })).toHaveJSProperty('href', origin + path);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Queue checked build' }).click();
  const queue = page.getByRole('dialog', { name: 'Queue a checked build' });
  await queue.getByLabel('Pull request number').fill('180');
  await queue.getByLabel('Page paths, one per line').fill('/schedule?view=calendar');
  await queue.getByRole('button', { name: 'Queue checked build' }).click();
  await expect(details.getByRole('link', { name: 'Review /schedule?view=calendar' })).toHaveJSProperty('href', origin + '/schedule?view=calendar');
  await details.getByRole('button', { name: 'Publish release' }).click();
  await page.getByRole('dialog', { name: 'Publish this release?' }).getByRole('button', { name: 'Publish', exact: true }).click();
  await details.getByRole('button', { name: 'Check status' }).click();
  await expect(details.getByRole('status')).toHaveText('Published');
  expect(requests).toEqual([]);
});

test('an unconfigured queue cannot claim the latest build is live', async ({ page }) => {
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/releases', route => route.fulfill({ json: {
    entries: [], previewSource: null, readySource: null, liveSource: null, publicationEnabled: false, staged: true,
  } }));
  await openAdmin(page, '?tab=releases');
  const queue = page.getByRole('region', { name: 'Release queue', exact: true });
  const pipeline = page.getByRole('region', { name: 'Pipeline status' });
  await expect(pipeline).toContainText('Status unavailable');
  await expect(pipeline.locator('[data-release-step="idle"]')).toHaveCount(5);
  await expect(page.getByRole('region', { name: 'Active releases' })).toContainText('No releases in the queue.');
  await expect(queue).not.toContainText(/up to date|latest checked build|live now/i);
  await expect(page.getByRole('button', { name: /Queue checked build|Publish release/ })).toHaveCount(0);
});

test('review existing pages, save an optional major note, and approve a release', async ({ page }, info) => {
  const source = 'a'.repeat(40);
  let entry: ReleaseEntry = {
    ...stagedBuild, source, base: 'b'.repeat(40), fingerprint: 'c'.repeat(64), pullRequest: 172,
    title: 'Planner and schedule update', paths: ['/pulls', '/schedule?view=calendar'],
    note: null, state: 'queued', target: null, revision: 1,
  };
  let confirmed = 0;
  let refreshes = 0;
  let loadFailures = 0;
  let ready = false;
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/releases', route => {
    if (route.request().method() === 'POST') {
      const command = route.request().postDataJSON() as ReleaseCommand;
      if (command.action !== 'queue') expect(command.revision).toBe(entry.revision);
      if (command.action === 'save-note') entry = { ...entry, note: command.note, revision: entry.revision + 1 };
      if (command.action === 'publish') {
        confirmed++;
        entry = { ...entry, state: 'publishing', revision: entry.revision + 1 };
        loadFailures++;
        return route.abort();
      }
      if (command.action === 'refresh') {
        refreshes++;
        if (refreshes === 1) {
          loadFailures++;
          return route.fulfill({ status: 503, json: { error: 'Verification temporarily unavailable.' } });
        }
        entry = { ...entry, state: 'published', revision: entry.revision + 1 };
      }
    } else if (loadFailures > 0) {
      loadFailures--;
      return route.fulfill({ status: 503, json: { error: 'Queue temporarily unavailable.' } });
    }
    const older = { ...entry, source: 'f'.repeat(40), title: 'Earlier planner build', state: 'superseded' };
    return route.fulfill({ json: { entries: [entry, older], previewSource: source, readySource: ready ? source : null, publicationEnabled: true, staged: true } });
  });
  await page.goto('/game-modes');
  await setTheme(page, info.project.name === 'mobile' ? 'light' : 'dark');
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/dashboard/campaigns?tab=releases'));
  const row = page.getByRole('button', { name: /Planner and schedule update/ });
  const archived = page.getByRole('button', { name: /Earlier planner build Superseded/ });
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(archived).not.toBeVisible();
  await page.getByText('Release history', { exact: true }).click();
  await expect(archived).toBeVisible();
  await expect(archived).toHaveAttribute('data-release-status', 'superseded');
  await page.getByText('Release history', { exact: true }).click();
  await row.focus();
  await row.press('Enter');
  const details = page.getByRole('region', { name: 'Release details' });
  if (info.project.name === 'mobile') await expect(details.getByRole('heading', { name: 'Planner and schedule update' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Queue checked build' })).toBeVisible();
  for (const path of entry.paths) {
    await expect(details.getByRole('link', { name: 'Review ' + path })).toHaveAttribute('href',
      '/api/dashboard/release-review?' + new URLSearchParams({ source, path }));
  }
  await expect(details.getByRole('link', { name: 'Live /schedule?view=calendar' })).toHaveAttribute('href', 'https://www.arkpedia.net/schedule?view=calendar');
  await expect(details.getByRole('button', { name: 'Publish release' })).toHaveCount(0);
  await expect(details.getByText(/Queue the current version/)).toBeVisible();
  const step = page.getByRole('list', { name: 'Release pipeline' }).locator('[aria-current="step"]');
  await expect(step).toContainText('Queued');
  ready = true;
  await page.getByRole('button', { name: 'Refresh queue' }).click();
  await expect(details.getByRole('button', { name: 'Publish release' })).toBeEnabled();
  await expect(row).toHaveAttribute('data-release-status', 'ready');
  await expect(step).toContainText('Live');
  await expect(step).toHaveAttribute('data-release-step', 'next');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await details.getByRole('checkbox', { name: 'Include an update note' }).check();
  const editions = details.getByRole('group', { name: 'What’s new edition' });
  await expect(editions.getByRole('button', { name: 'Arknights' })).toHaveAttribute('aria-pressed', 'true');
  await editions.getByRole('button', { name: 'Endfield' }).click();
  await details.getByRole('textbox', { name: 'Note title' }).fill('The new planner');
  await details.getByRole('textbox', { name: 'Update notes' }).fill('Easier to plan pulls and look up dates.');
  await details.getByRole('checkbox', { name: 'Show as a major-update pop-up' }).check();
  await expect(details.getByRole('button', { name: 'Publish release' })).toBeDisabled();
  await details.getByRole('button', { name: 'Preview note' }).click();
  await expect(page.getByRole('dialog', { name: 'The new planner' })).toBeVisible();
  await page.keyboard.press('Escape');
  await details.getByRole('button', { name: 'Save note' }).click();
  await expect(details.getByRole('button', { name: 'Publish release' })).toBeEnabled();
  expect(entry.note?.edition).toBe('endfield');
  expect(confirmed).toBe(0);
  await details.getByRole('button', { name: 'Publish release' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Publish this release?' });
  await expect(confirmation.getByText('PR #172')).toBeVisible();
  await expect(confirmation.getByRole('listitem').filter({ hasText: '/schedule?view=calendar' })).toBeVisible();
  await expect(confirmation.getByText(/“The new planner”, shown as a major-update pop-up/)).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  expect(confirmed).toBe(0);
  await details.getByRole('button', { name: 'Publish release' }).click();
  await page.clock.install();
  await confirmation.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(details.getByRole('status')).toHaveText('Checking publication status…');
  await expect(details.getByRole('button', { name: 'Publish release' })).toBeDisabled();
  await expect(details.getByRole('textbox', { name: 'Note title' })).toBeDisabled();
  // The click alone announces nothing: the request was cut off and the queue has not answered.
  expect(await announced(page)).toEqual(['Update note saved']);
  await page.clock.fastForward(15_001);
  await expect(details.getByRole('status')).toHaveText('Publishing');
  await expect(details.getByRole('progressbar', { name: 'Publishing to production' })).toBeVisible();
  await expect(step).toHaveAttribute('data-release-step', 'running');
  expect(confirmed).toBe(1);
  const failedLoad = page.waitForResponse(response => response.url().endsWith('/api/dashboard/releases')
    && response.request().method() === 'GET' && response.status() === 503);
  await page.clock.fastForward(15_001);
  await failedLoad;
  await expect(details.getByRole('status')).toHaveText('Publishing');
  expect(await announced(page)).toEqual(['Update note saved']);
  await expect.poll(async () => {
    await page.clock.runFor(15_001);
    return refreshes;
  }).toBe(2);
  await expect(details.getByRole('status')).toHaveText('Published');
  expect(confirmed).toBe(1);
  // Told once, when the queue reported it live, and it stays on the card and behind the bell.
  expect(await announced(page)).toEqual(['Release is live', 'Update note saved']);
  await expect(details.getByText('This release is live.')).toBeVisible();
  await expect(details.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Currently live' })).toContainText('Planner and schedule update');
  await page.getByRole('button', { name: /^Notifications/ }).click();
  const recent = page.getByRole('dialog', { name: 'Recent notifications' });
  await expect(recent.getByRole('listitem').first()).toContainText('Release is live');
  await expect(recent.getByRole('link', { name: /Open live site/ })).toHaveAttribute('href', 'https://www.arkpedia.net');
  await page.keyboard.press('Escape');
  await expect(details.getByRole('heading', { name: 'Release pages' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Active releases' }).getByRole('button')).toHaveCount(0);
  expect(entry.note?.major).toBe(true);
});

test('a publish that production refuses says so and can be tried again', async ({ page }) => {
  const source = 'a'.repeat(40);
  let entry: ReleaseEntry = {
    ...stagedBuild, source, base: 'b'.repeat(40), fingerprint: 'c'.repeat(64), pullRequest: 181,
    title: 'Stage list filters', paths: ['/stages'], note: null, state: 'queued', target: null, revision: 1,
  };
  let attempts = 0;
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/releases', route => {
    if (route.request().method() === 'POST') {
      const command = route.request().postDataJSON() as ReleaseCommand;
      if (command.action === 'publish' && ++attempts === 1) {
        return route.fulfill({ status: 409, json: { error: 'Production is serving a different build.' } });
      }
      if (command.action === 'publish') entry = { ...entry, state: 'publishing', revision: entry.revision + 1 };
      if (command.action === 'refresh') entry = { ...entry, state: 'published', revision: entry.revision + 1 };
    }
    return route.fulfill({ json: { entries: [entry], previewSource: source, readySource: source, publicationEnabled: true, staged: true } });
  });
  await page.goto('/game-modes');
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/dashboard/campaigns?tab=releases'));
  const details = page.getByRole('region', { name: 'Release details' });
  const confirmation = page.getByRole('dialog', { name: 'Publish this release?' });
  await details.getByRole('button', { name: 'Publish release' }).click();
  await expect(confirmation.getByText('None. Readers are not told about this release.')).toBeVisible();
  await confirmation.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(details).toHaveAttribute('data-release-failed', 'true');
  await expect(details.getByText('Not published.')).toBeVisible();
  await expect(details.getByText('Production is serving a different build.')).toBeVisible();
  await expect(details.getByText('This release is live.')).toHaveCount(0);
  const toast = page.locator('[data-admin-toast]').filter({ hasText: 'Release not published' });
  await expect(toast).toContainText('Stage list filters');
  expect(await announced(page)).toEqual(['Release not published']);

  // Trying again clears the failure, and the queue's answer is what announces the release.
  await details.getByRole('button', { name: 'Publish release' }).click();
  await page.clock.install();
  await confirmation.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(details.getByRole('status')).toHaveText('Publishing');
  await expect(details).not.toHaveAttribute('data-release-failed');
  await expect(details.getByText('Not published.')).toHaveCount(0);
  expect(await announced(page)).toEqual(['Release not published']);
  await page.clock.fastForward(15_001);
  await expect(details.getByRole('status')).toHaveText('Published');
  await expect(details.getByText('This release is live.')).toBeVisible();
  expect(await announced(page)).toEqual(['Release is live', 'Release not published']);
});

test('a retry that production refuses is reported once', async ({ page }) => {
  const source = 'a'.repeat(40);
  let entry: ReleaseEntry = {
    ...stagedBuild, source, base: 'b'.repeat(40), fingerprint: 'c'.repeat(64), pullRequest: 190,
    title: 'Base planner layout', paths: ['/base'], note: null, state: 'publishing', target: null, revision: 4,
  };
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/releases', route => {
    if (route.request().method() === 'POST') {
      // Production gave the build back: the row is queued again and the request fails.
      entry = { ...entry, state: 'queued', revision: entry.revision + 1 };
      return route.fulfill({ status: 409, json: { error: 'Production rolled this build back.' } });
    }
    return route.fulfill({ json: { entries: [entry], previewSource: source, readySource: source, publicationEnabled: true, staged: true } });
  });
  await page.goto('/game-modes');
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/dashboard/campaigns?tab=releases'));
  const details = page.getByRole('region', { name: 'Release details' });
  await details.getByRole('button', { name: 'Retry publication' }).click();
  await page.getByRole('dialog', { name: 'Publish this release?' }).getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(details).toHaveAttribute('data-release-failed', 'true');
  await expect(details.getByText('Production rolled this build back.')).toBeVisible();
  await expect(details.getByRole('button', { name: 'Publish release' })).toBeEnabled();
  expect(await announced(page)).toEqual(['Release not published']);
});

test('import, create, publish and edit offline events in Admin', async ({ page }, info) => {
  const event = {
    name: 'Sample Endfield exhibition', country: 'Japan', lat: 35.67, lng: 139.76,
    startTime: '2026-12-16T10:00:00+09:00', endTime: '2026-12-21T18:00:00+09:00',
    url: 'https://example.org/exhibition', kind: 'collab',
  };
  const request = offlineEventsDemo();
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/offline-events', async route => {
    const result = await request('/api/dashboard/offline-events', { method: route.request().method(), body: route.request().postData() });
    return route.fulfill({ status: result.status, json: await result.json() });
  });
  await page.goto('/game-modes');
  await setTheme(page, info.project.name === 'mobile' ? 'light' : 'dark');
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/dashboard/campaigns?tab=releases&view=offline-events'));
  const section = page.getByRole('region', { name: 'Offline events' });
  await expect(section.getByText('No drafts to review.')).toBeVisible();
  await section.getByRole('button', { name: 'Import drafts', exact: true }).click();
  const importer = page.getByRole('dialog', { name: 'Import offline event drafts' });
  const field = importer.getByRole('textbox', { name: 'Draft batch from the weekly report' });
  await field.fill('invalid draft batch');
  await importer.getByRole('button', { name: 'Import as drafts' }).click();
  await expect(importer.getByRole('alert')).toHaveText('Paste a valid JSON batch from the weekly report.');
  await field.fill(JSON.stringify({ events: [event, event] }));
  await importer.getByRole('button', { name: 'Import as drafts' }).click();
  await expect(section.getByRole('status')).toHaveText('Imported 1 draft. Skipped 1 duplicate.');
  await expect(section.getByText('Published from Admin')).not.toBeVisible();
  const drafts = section.getByRole('list', { name: 'Draft events' });
  await expect(drafts.getByRole('link', { name: 'Source' })).toHaveAttribute('href', event.url);
  await drafts.getByRole('button', { name: 'Edit' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit offline event draft' });
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill('Reviewed Endfield exhibition');
  await expect(editor.getByLabel('Starts (local time)')).toHaveValue('2026-12-16T10:00');
  await expect(editor.getByLabel('Starts UTC offset')).toHaveValue('+09:00');
  await editor.getByRole('button', { name: 'Save draft' }).click();
  await expect(drafts.getByText('Reviewed Endfield exhibition')).toBeVisible();

  const create = section.getByRole('button', { name: 'New draft' });
  await create.click();
  const creator = page.getByRole('dialog', { name: 'New offline event draft' });
  await creator.getByLabel('Name', { exact: true }).fill('Reviewed Endfield exhibition');
  await creator.getByLabel('Country').fill(event.country);
  await creator.getByLabel('Latitude').fill(String(event.lat));
  await creator.getByLabel('Longitude').fill(String(event.lng));
  await creator.getByLabel('Starts (local time)').fill('2026-12-16T10:00');
  await creator.getByLabel('Starts UTC offset').fill('+09:00');
  await creator.getByLabel('Ends (local time)').fill('2026-12-16T18:00:30');
  await creator.getByLabel('Ends UTC offset').fill('+09:00');
  await creator.getByLabel('Source link').fill('https://example.org/fan-meetup');
  await creator.getByRole('combobox', { name: 'Event type' }).click();
  await creator.getByRole('option', { name: 'Fan event' }).click();
  const save = creator.getByRole('button', { name: 'Save draft' });
  await save.click();
  await expect(creator.getByRole('alert')).toHaveText('An event with this name, country, and start date already exists.');
  await expect(creator.getByLabel('Source link')).toHaveValue('https://example.org/fan-meetup');
  await creator.getByLabel('Name', { exact: true }).fill('Arknights fan meetup');
  const created = page.waitForRequest(req => req.url().endsWith('/api/dashboard/offline-events') && req.method() === 'POST');
  await save.click();
  expect((await created).postDataJSON()).toEqual({ action: 'import', content: { events: [{
    ...event, name: 'Arknights fan meetup', endTime: '2026-12-16T18:00:30+09:00',
    url: 'https://example.org/fan-meetup', kind: 'fan',
  }] } });
  await expect(section.getByRole('status')).toHaveText('Draft created.');
  await expect(create).toBeFocused();
  await expect(section.getByText('Published from Admin')).not.toBeVisible();
  const meetup = drafts.getByRole('listitem').filter({ hasText: 'Arknights fan meetup' });
  await expect(meetup.getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://example.org/fan-meetup');
  await meetup.getByRole('button', { name: 'Publish', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Publish to World?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(meetup).toBeVisible();
  await meetup.getByRole('button', { name: 'Publish', exact: true }).click();
  await confirm.getByRole('button', { name: 'Publish event' }).click();
  await expect(section.getByRole('status')).toHaveText('Event published. World was refreshed.');
  // Each answer from the server is behind the bell, newest first, and names its event.
  expect(await announced(page)).toEqual(['Event published', 'Draft created', 'Draft saved', 'Imported 1 draft']);
  await expect(meetup).not.toBeVisible();
  await expect(drafts.getByText('Reviewed Endfield exhibition')).toBeVisible();
  await section.getByText('Published from Admin').click();
  const published = section.getByRole('list', { name: 'Published events' });
  const publishedEdit = published.getByRole('button', { name: 'Edit', exact: true });
  await expect(published.getByText('Arknights fan meetup')).toBeVisible();
  await expect(published.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
  await publishedEdit.focus();
  await publishedEdit.press('Enter');
  const publishedEditor = page.getByRole('dialog', { name: 'Edit published event' });
  const source = publishedEditor.getByLabel('Source link');
  await expect(source).toHaveValue('https://example.org/fan-meetup');
  await source.fill('https://example.org/cancelled');
  await source.press('Escape');
  await expect(publishedEdit).toBeFocused();
  await expect(published.getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://example.org/fan-meetup');
  await publishedEdit.press('Enter');
  await source.fill('https://example.org/corrected-source');
  await publishedEditor.getByLabel('Ends (local time)').fill('2026-12-16T19:00:30');
  await publishedEditor.getByRole('button', { name: 'Save changes' }).click();
  await expect(section.getByRole('status')).toHaveText('Event updated. World was refreshed.');
  await expect(publishedEdit).toBeFocused();
  await section.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(published.getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://example.org/corrected-source');
  await expect(drafts.getByText('Arknights fan meetup')).toHaveCount(0);
  await publishedEdit.click();
  await expect(publishedEditor.getByLabel('Ends (local time)')).toHaveValue('2026-12-16T19:00:30');
  await publishedEditor.getByRole('button', { name: 'Cancel' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
