import { useRegionalTime } from '@/lib/time/useRegionalTime';
import PageMeta from '@/components/layout/PageMeta';
import { regionalSkinCollections, withAnnouncedSkinShops } from '@/lib/time/regional';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import { applyShopReview, type ShopReviewCandidate } from '@/lib/skin-shop-review/model';
import { compileShopReview } from '@/lib/skin-shop-review/compile';
import { alignReleasedSkinCollections } from '@/lib/skins/releasedCollections';
import { liveShopReview } from '@/lib/skin-shop-review/server';
import { withPlannerDynamicArt, loadDynamicArtIndex } from '@/lib/skins/dynamicArtFallback';
import { skinDynamicArt } from '@/lib/skins/dynamicArt';
import { plannerSkinPageData } from '@/lib/skins/skinPageData';
import { useMemo } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PLANNER_TEXT } from '@/components/planner/strings';
import { slot, withSlots } from '@/components/pulls/withSlots';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import SkinPlanner from '@/components/skins/SkinPlanner';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { packSkinPage } from '@/lib/skins/skinPageRows';
import { packSkinPlannerRows } from '@/lib/skins/skinPlannerRows.server';
import { restoreSkinPlannerPage } from '@/lib/skins/skinPlannerRows';
import { useReaderClock } from '@/lib/time/readerClock';
import { useAccount } from '@/lib/account/accountStore';
import { skinPlanKeys, useSkinPlan } from '@/lib/skins/skinPlan';
import type { PlannedSkin } from '@/lib/pulls/skins';
import type { SkinCollection } from '@/lib/pulls/skinCollections';

/*
 * The Skin Planner (Planner menu): the outfits the reader means to buy, by the event shops
 * that sell them for Originite Prime and when (components/skins/SkinPlanner), on the plan the
 * Skins page's ☆ and the Pull Planner's skin section share (lib/skins/skinPlan).
 */

interface Props {
  cnShopReview?: ShopReviewCandidate | null;
  catalogue: PlannedSkin[];
  collections: SkinCollection[];
  /** Each shop's event poster by the event's name (lib/pulls/skinEventArt.ts). */
  eventArt?: Record<string, string>;
  /** The request's clock, unix milliseconds, rounded to the minute (contentPageClock). */
  now: number;
}

export default function SkinPlannerPage({ catalogue, collections: globalCollections, eventArt, now }: Props) {
  const { server, schedule, globalSchedule } = useRegionalTime();
  const collections = useMemo(() => {
    const shops = withAnnouncedSkinShops(globalCollections, catalogue, globalSchedule);
    return server === 'en' ? shops : regionalSkinCollections(shops, schedule, server);
  }, [globalCollections, catalogue, globalSchedule, schedule, server]);
  const clock = useReaderClock(now, { tickMs: 1000, onFocus: true });
  const today = serverCalendarTime(new Date(clock), server).toISOString().slice(0, 10);
  const savedKeys = useMemo(() => skinPlanKeys(catalogue), [catalogue]);
  const account = useAccount();
  const owned = useMemo(() => (account ? new Set(account.skins) : null), [account]);
  const ownedKeys = useMemo(() => new Set(catalogue.filter(skin => skin.skinId && owned?.has(skin.skinId)).flatMap(skin => [skin.id, skin.name])), [catalogue, owned]);
  const [ids, setIds] = useSkinPlan(savedKeys, ownedKeys);
  const t = useSiteText(PLANNER_TEXT);
  return (
    <>
      <PageMeta title={t('skinPlanner.title')} description={t('skinPlanner.description')} path="/skin-planner" />
      <PageHeader eyebrow={t('skinPlanner.eyebrow')} title={t('skinPlanner.heading')}
        sub={withSlots(t('skinPlanner.sub', { link: slot('link') }), { link: <Link prefetch={false} href="/pull-planner">{t('skinPlanner.pullPlanner')}</Link> })} />
      <main>
        <section className="op-section">
          <SkinPlanner catalogue={catalogue} collections={collections} today={today} now={clock} ids={ids} onChange={setIds} owned={owned} eventArt={eventArt} />
        </section>
      </main>
    </>
  );
}

/** A release from before the shops' posters has none: they come from the bundled event records,
 *  as the Reward Tracker's finalize reads them. */
async function releasedShopArt(collections: SkinCollection[]) {
  const [{ skinShopEventArt }, { getCalendarEvents }] = await Promise.all([import('@/lib/pulls/skinEventArt'), import('@/lib/schedule/globalEvidenceServer')]);
  return skinShopEventArt(collections, getCalendarEvents());
}

/* bundledWhenUnpublished: no release before this has /skin-planner, and on Vercel there is no
   data/ to build it from. The builder reads the skins and events compiled into the bundle and
   the shop rotations' module imports. */
SkinPlannerPage.restorePageProps = restoreSkinPlannerPage;

export const getStaticProps = withPageTransport(withContentPage<Props>('/skin-planner', async () => {
  const [{ getAllSkins }, { getAllEvents }, { getEventCalendar }, { pullSkinCatalogue }, { pullSkinCollections, skinReleaseDates }, { skinShopEventArt }] = await Promise.all([
    import('@/lib/skins/skins'), import('@/lib/schedule/schedule'), import('@/lib/home/frontPageContent'), import('@/lib/pulls/skins'), import('@/lib/pulls/skinCollections'), import('@/lib/pulls/skinEventArt'),
  ]);
  const skins = getAllSkins();
  const events = getAllEvents();
  const pointers = skinDynamicArt(await loadDynamicArtIndex(), skins);
  const catalogue = pullSkinCatalogue(skins, skinReleaseDates(events, skins), pointers);
  const predicted = new Set(getEventCalendar().filter((event) => event.isPredicted).map((event) => event.name));
  // `now` is the request's clock, from contentPageClock (lib/content/pageClock.ts).
  const collections = pullSkinCollections(events, skins, catalogue, predicted);
  return { props: {
    catalogue, collections, eventArt: skinShopEventArt(collections, events),
    cnShopReview: compileShopReview(events, skins, catalogue, predicted, pointers),
  } };
}, {
  bundledWhenUnpublished: true,
  finalize: async ({ cnShopReview, ...props }, context) => {
    const review = await liveShopReview(cnShopReview ?? null, props.catalogue, context.revalidateReason);
    const active = applyShopReview(props.catalogue, props.collections, review);
    return plannerSkinPageData(await withPlannerDynamicArt({
      ...props, eventArt: props.eventArt ?? await releasedShopArt(props.collections),
      catalogue: active.catalogue, collections: await alignReleasedSkinCollections(props, active.collections),
    }));
  },
}), props => packSkinPlannerRows(packSkinPage(props, 'catalogue', ['catalogue'])));
