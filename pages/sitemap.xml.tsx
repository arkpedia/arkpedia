import type { GetServerSideProps } from 'next';

/**
 * The sitemap, written per request from the live release's page list (lib/seo/sitemap.ts): a
 * new operator, event or content page is listed the day its release goes live, with no
 * deploy. Discovery also follows the page listing schedule at request time.
 * robots.txt names it. Nothing renders: the response is the XML itself.
 */
export default function Sitemap() {
  return null;
}

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  const [{ loadRelease }, { sitemapRoutes, sitemapXml }, { readPublicPageVisibility }, { endfieldOperatorRoutes }] = await Promise.all([
    import('@/lib/content/release'), import('@/lib/seo/sitemap'), import('@/lib/page-visibility/store'), import('@/lib/edition/endfieldPages'),
  ]);
  const [loaded, visibility, endfield] = await Promise.all([loadRelease(), readPublicPageVisibility(),
    // Made from the release's records, so its page list does not name them.
    endfieldOperatorRoutes().catch(() => [])]);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.write(sitemapXml(sitemapRoutes([...Object.keys(loaded?.manifest.pages ?? {}), ...endfield], visibility.listed, visibility.unlisted)));
  res.end();
  return { props: {} };
};
