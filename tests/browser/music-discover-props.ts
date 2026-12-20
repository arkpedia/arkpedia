import type { Page } from '@playwright/test';
import { unpackPageProps } from '../../lib/content/pageRows';
import { restoreDiscoverProps } from '../../lib/music/discoverPageData';

/** Read the same combined catalogue Discover renders before the selected game filters it. */
export async function discoverProps(page: Page) {
  const data = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
  return restoreDiscoverProps(unpackPageProps(data.props.pageProps));
}
