import { publicRotations } from '../sponsors/rotation';
import { contentPageClock, type PageClockField, type PageClockMoment } from './pageClock';
import { defaultContentRevalidate } from './revalidation';
import { packPageProps, type PackedPage, type RowField, type RowPackingOptions } from './pageRows';
import { REGIONAL_ROUTES, missingPageTables, pageTables } from './tables.mjs';
import { operatorPageRoute } from '../operators/operatorPagePaths';
import { loadRelease, readPageProps } from './release';
import { checkSponsorCampaigns, unifiedLootBarCampaigns, type SponsorCampaignTable } from '../sponsors/campaigns';
export { contentChannel } from './release';
import type { GetStaticProps, GetStaticPropsContext, GetStaticPropsResult, Redirect } from 'next';
import { contentRoute, type ContentRelease } from './types';

/** One loader per table a route declares in lib/content/tables.mjs, each importing its
 *  data file. Written inside the getStaticProps call, so Next drops them from the
 *  browser build along with it: the tables reach the browser only through props. */
export type ContentTableLoaders = Record<string, () => Promise<unknown>>;

// Exports stay clock-free; every other path is a request and gets its moment.
const moment = (): PageClockMoment => process.env.ARKPEDIA_EXPORT_CONTENT === '1' ? { exporting: true } : { now: Date.now() };

const warnedTables = new Set<string>();
let warnedSponsors = false;
/** Give props every table the route declares, without touching a cached payload. A
 *  table the props already carry (the release's copy) always wins. */
async function attachTables<P extends object>(template: string, props: P, loaders: ContentTableLoaders, release?: string): Promise<P> {
  const missing = missingPageTables(template, props);
  if (!missing.length) return props;
  if (release) {
    // A release exported before these joined the route's tables. The next content run
    // re-exports every page (the generator commit is part of the release id), and
    // validate-release refuses a release without them, so only an older one lands here.
    const key = `${release}:${template}`;
    if (!warnedTables.has(key)) { warnedTables.add(key); console.warn(`[content] Release ${release.slice(0, 12)} predates ${missing.join(', ')} on ${template}; using this deployment's copy.`); }
  }
  const tables = { ...(props as { __contentTables?: Record<string, unknown> }).__contentTables };
  for (const name of missing) tables[name] = await loaders[name]();
  return { ...props, __contentTables: tables };
}

async function readSponsors(value?: unknown): Promise<SponsorCampaignTable> {
  const table = unifiedLootBarCampaigns(checkSponsorCampaigns(value ?? (await import('../../data/sponsor-campaigns.json')).default));
  // Runtime uses the published catalogue after merging editor artwork. A
  // content export instead resolves against its own source before publication.
  // Keep the export's artwork and banner catalogues out of the Worker API bundle.
  if (process.env.ARKPEDIA_WORKER !== '1' && process.env.ARKPEDIA_EXPORT_CONTENT === '1') {
    return (await import('../sponsors/eventCampaigns')).resolveSponsorEvents(table);
  }
  return table;
}

async function readerOverrides(table: SponsorCampaignTable): Promise<SponsorCampaignTable> {
  const { dashboardEnv, dashboardDatabase } = await import('../dashboard/access');
  const db = dashboardDatabase(dashboardEnv());
  const { mergeCampaigns, cachedCampaignSettings } = await import('../dashboard/campaignStore');
  const includeDrafts = process.env.NODE_ENV !== 'production' || process.env.ARKPEDIA_PREVIEW === '1';
  const { edits, plans } = db ? await cachedCampaignSettings(db) : { edits: [], plans: {} };
  const merged = mergeCampaigns(table.campaigns, edits)
    .filter(c => c.status === 'active' || (includeDrafts && c.status === 'draft'));
  const { publishedCampaignSchedule } = await import('../dashboard/publishedCampaignEvents');
  const { scheduledCampaigns } = await import('../sponsors/campaignSchedule');
  const campaigns = scheduledCampaigns(merged, await publishedCampaignSchedule(merged));
  return { ...table, campaigns, rotations: publicRotations(campaigns, plans) };
}

/** A release compiles event and banner windows once and carries them without a clock.
 * A request adds its render time for hydration, keeping future windows for an open tab. */
async function attachSponsors<P extends object>(props: P): Promise<P> {
  const tables = (props as { __contentTables?: Record<string, unknown> }).__contentTables ?? {};
  const now = moment();
  const read = () => readSponsors(tables['sponsor-campaigns']);
  // The export throws on a record it cannot show honestly, which stops that release. A
  // request must not: a record this deployment's code rejects (a placement added later,
  // say) would otherwise fail every page's revalidation, so it shows no sponsor instead.
  if ('exporting' in now) return { ...props, __contentTables: { ...tables, 'sponsor-campaigns': await read() } };
  let table: SponsorCampaignTable = { version: 1, campaigns: [] };
  try { table = { ...await readerOverrides(await read()), now: now.now }; } catch (error) {
    if (!warnedSponsors) { warnedSponsors = true; console.warn('[content] Sponsor campaigns unreadable; showing none:', error instanceof Error ? error.message : error); }
  }
  return { ...props, __contentTables: { ...tables, 'sponsor-campaigns': table } };
}

/**
 * The sponsor campaigns for a page that is not a content route (About, Privacy, the video
 * pages): it has no release props of its own, so it takes the table the live release
 * published with /support, else this deployment's copy, as of now. The header's Sponsored
 * slot (components/ui/PageHeader) reads it. Never fails the page: unreadable means no sponsor.
 */
export async function withSiteTables<P extends object>(props: P, includeOverrides = true): Promise<P> {
  let table: SponsorCampaignTable = { version: 1, campaigns: [] };
  let release: ContentRelease | undefined;
  try {
    const loaded = await loadRelease().catch(() => undefined);
    const published = loaded ? await readPageProps(loaded, '/support').catch(() => null) : null;
    const publishedTable = (published?.__contentTables as Record<string, unknown> | undefined)?.['sponsor-campaigns'];
    const source = await readSponsors(publishedTable);
    table = { ...(includeOverrides ? await readerOverrides(source) : source), now: Date.now() };
    // Resolve sponsor images against the same revision that published their paths.
    // The dashboard catalogue reads the original table for its cross-build API.
    if (publishedTable) release = includeOverrides ? loaded?.pageContext : loaded?.context;
  } catch (error) {
    if (!warnedSponsors) { warnedSponsors = true; console.warn('[content] Sponsor campaigns unreadable; showing none:', error instanceof Error ? error.message : error); }
  }
  return {
    ...props,
    ...(release ? { __contentRelease: release } : {}),
    __contentTables: { ...(props as { __contentTables?: Record<string, unknown> }).__contentTables, 'sponsor-campaigns': table },
  };
}

/** getStaticProps for a page with no data of its own that still shows the site's tables.
 *  Revalidated so a campaign starts and ends there without a deploy. */
export const siteTablesStaticProps: GetStaticProps = async () => ({ props: await withSiteTables({}), revalidate: 1500 });

/**
 * What a page's own data builder returns. No `revalidate`: a page served from the
 * release never calls its builder, so an interval set there silently never reached
 * Next (/schedule's 1200 did nothing). Pass it as withContentPage's option. No clock
 * fields either: contentPageClock sets `now`/`buildDay` per request, and a builder
 * that read the clock would freeze the export's moment into the release.
 */
export type ContentPageBuilder<P> = (context: GetStaticPropsContext) => Promise<
  | { props: P | Omit<P, PageClockField> | Promise<P | Omit<P, PageClockField>>; revalidate?: never }
  | { notFound: true; revalidate?: never }
  | { redirect: Redirect; revalidate?: never }
>;


export interface ContentPageOptions<P> {
  /** Runs on every request's props, the release's or the builder's (never in the export).
   * Context distinguishes a clean prerender from runtime ISR for build-only fallbacks. */
  finalize?: (props: P, context: GetStaticPropsContext) => Promise<P>;
  revalidate?: number;
  tables?: ContentTableLoaders;
  /**
   * Build the page with its own builder at runtime too (ISR on Vercel) while the live
   * release does not publish the route. Without it such a regeneration throws
   * "Published content is missing <route>", and Next keeps serving the page the deploy
   * prerendered until a release compiled by this code goes live: up to a day for a route
   * a deploy has just made a content route (/community, 2026-09-26). Only for a static
   * route whose builder reads nothing but compiled-in modules: Vercel's function traces
   * leave data/ and public/ out of a content route (next.config.js), so a builder that
   * reads a data file fails there. scripts/tests/test-previous-release-props.ts runs each
   * route the previous release lacks this way, from a directory with no data/ in it.
   */
  bundledWhenUnpublished?: boolean;
}

/** Opt in at the outer edge of getStaticProps, after tables, clocks and any release upgrades.
 * The content compiler shares these builders and must continue to receive ordinary records. */
export function withPageTransport<P extends object, W extends object>(
  read: GetStaticProps<P>, encode: (props: P) => W,
): GetStaticProps<P | W> {
  return async context => {
    const result = await read(context);
    if (!('props' in result) || process.env.ARKPEDIA_EXPORT_CONTENT === '1') return result;
    return { ...result, props: encode(result.props) };
  };
}

export function withPageRows<P extends object>(
  read: GetStaticProps<P>, fields: readonly RowField<P>[], options?: RowPackingOptions,
): GetStaticProps<P | PackedPage> {
  return withPageTransport(read, props => packPageProps(props, fields, options));
}

/** Build and ISR use the same reader. No remote code or credentials are shipped. */
export function withContentPage<P extends object>(template: string, builder: ContentPageBuilder<P>, options: ContentPageOptions<P> = {}): GetStaticProps<P> {
  // The page and lib/content/tables.mjs must name the same tables: validate-release
  // checks the list, and the browser reads what the loaders attach. Thrown at module
  // load, so a mismatch fails the build and the export rather than a request.
  const loaders = { ...options.tables, ...(REGIONAL_ROUTES.includes(template) ? { 'regional-schedules': async () => (await import('../time/regionalServer')).regionalTable(template) } : {}) };
  const declared = [...pageTables(template)].sort().join(', ');
  if (Object.keys(loaders).sort().join(', ') !== declared) {
    throw new Error(`${template} must pass a table loader for exactly: ${declared || '(none)'} (lib/content/tables.mjs)`);
  }
  // A dynamic route the release lacks is a 404 (below), never the builder's page.
  if (options.bundledWhenUnpublished && template.includes('[')) {
    throw new Error(`${template}: bundledWhenUnpublished is for static routes only`);
  }
  const revalidate = () => process.env.ARKPEDIA_CONTENT_TEST === '1' ? 1 : (options.revalidate ?? defaultContentRevalidate(template));
  const bundled = async (context: GetStaticPropsContext): Promise<GetStaticPropsResult<P>> => {
    const result = await builder(context);
    if (!('props' in result)) return result;
    if ('revalidate' in result) throw new Error(`${template}: set revalidate as a withContentPage option, not in the page data`);
    return { props: await result.props as P };
  };
  return async (context: GetStaticPropsContext): Promise<GetStaticPropsResult<P>> => {
    // Local source data is present while prerendering and in local development.
    // Vercel ISR functions intentionally exclude it from their file traces; at
    // runtime they must use the published content release instead.
    const bundledFallbackAvailable = context.revalidateReason === 'build'
      || process.env.VERCEL !== '1'
      || process.env.ARKPEDIA_CONTENT_DISABLED === '1';
    const loaded = await loadRelease();
    if (loaded) {
      const route = contentRoute(template, context.params);
      const resolved = operatorPageRoute(loaded.manifest.pages, route) ?? route;
      const file = loaded.manifest.pages[resolved];
      if (!file) {
        if (template.includes('[')) return { notFound: true, revalidate: process.env.ARKPEDIA_CONTENT_TEST === '1' ? 1 : 60 };
        if (!bundledFallbackAvailable && !options.bundledWhenUnpublished) throw new Error(`Published content is missing ${route}`);
        const fallback = await bundled(context);
        if ('props' in fallback) fallback.props = await attachSponsors(await attachTables(template, contentPageClock(template, await fallback.props, moment()), loaders));
        if ('props' in fallback && options.finalize) fallback.props = await options.finalize(await fallback.props, context);
        return { ...fallback, revalidate: revalidate() };
      }
      try {
        const props = await readPageProps(loaded, route);
        if (!props) {
          if (template.includes('[')) return { notFound: true, revalidate: process.env.ARKPEDIA_CONTENT_TEST === '1' ? 1 : 60 };
          throw new Error('Published content page disappeared');
        }
        const currentProps = await attachSponsors(await attachTables(template, contentPageClock(template, { ...props, __contentRelease: loaded.pageContext } as unknown as P, moment()), loaders, loaded.context.release));
        return { props: options.finalize ? await options.finalize(currentProps, context) : currentProps, revalidate: revalidate() };
      } catch (error) {
        // An ISR failure preserves Next's previous valid page. A cold request can
        // use the shipped snapshot; existing pages must not be replaced by stale data.
        if (context.revalidateReason === 'stale' || context.revalidateReason === 'on-demand') throw error;
        console.warn('[content] Using bundled page:', error instanceof Error ? error.message : error);
      }
    }
    if (!bundledFallbackAvailable) throw new Error(`Published content is unavailable for ${contentRoute(template, context.params)}`);
    const fallback = await bundled(context);
    // The content export takes this path too, so this is where a release gets its tables.
    if ('props' in fallback) fallback.props = await attachSponsors(await attachTables(template, contentPageClock(template, await fallback.props, moment()), loaders));
    if ('props' in fallback && options.finalize && process.env.ARKPEDIA_EXPORT_CONTENT !== '1') fallback.props = await options.finalize(await fallback.props, context);
    return { ...fallback, revalidate: revalidate() };
  };
}
