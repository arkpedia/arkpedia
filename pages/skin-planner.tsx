import { useRegionalTime } from '@/lib/time/useRegionalTime';
import PageMeta from '@/components/layout/PageMeta';
import { regionalSkinCollections, withAnnouncedSkinShops } from '@/lib/time/regional';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import { applyShopReview, type ShopReviewCandidate } from '@/lib/skin-shop-review/model';
import { compileShopReview } from '@/lib/skin-shop-review/compile';
import { liveShopReview } from '@/lib/skin-shop-review/server';
import { withPlannerDynamicArt, loadDynamicArtIndex } from '@/lib/skins/dynamicArtFallback';
import { skinDynamicArt } from '@/lib/skins/dynamicArt';
import { useMemo } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PLANNER_TEXT } from '@/components/planner/strings';
import { slot, withSlots } from '@/components/pulls/withSlots';
import type { GetStaticProps } from 'next';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import SkinPlanner from '@/components/skins/SkinPlanner';
import { withContentPage } from '@/lib/content/server';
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
  /** The request's clock, unix milliseconds, rounded to the minute (contentPageClock). */
  now: number;
}

export default function SkinPlannerPage({ catalogue, collections: globalCollections, now }: Props) {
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
          <SkinPlanner catalogue={catalogue} collections={collections} today={today} now={clock} ids={ids} onChange={setIds} owned={owned} />
        </section>
      </main>
    </>
  );
}

/* bundledWhenUnpublished: no release before this has /skin-planner, and on Vercel there is no
   data/ to build it from. The builder reads the skins and events compiled into the bundle and
   the shop rotations' module imports. */
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/skin-planner', async () => {
  const [{ getAllSkins }, { getAllEvents }, { getEventCalendar }, { pullSkinCatalogue }, { pullSkinCollections, skinReleaseDates }] = await Promise.all([
    import('@/lib/skins/skins'), import('@/lib/schedule/schedule'), import('@/lib/home/frontPageContent'), import('@/lib/pulls/skins'), import('@/lib/pulls/skinCollections'),
  ]);
  const skins = getAllSkins();
  const events = getAllEvents();
  const pointers = skinDynamicArt(await loadDynamicArtIndex(), skins);
  const catalogue = pullSkinCatalogue(skins, skinReleaseDates(events, skins), pointers);
  const predicted = new Set(getEventCalendar().filter((event) => event.isPredicted).map((event) => event.name));
  // `now` is the request's clock, from contentPageClock (lib/content/pageClock.ts).
  return { props: {
    catalogue, collections: pullSkinCollections(events, skins, catalogue, predicted),
    cnShopReview: compileShopReview(events, skins, catalogue, predicted, pointers),
  } };
}, { bundledWhenUnpublished: true, finalize: async ({ cnShopReview, ...props }) =>
  withPlannerDynamicArt({ ...props, ...applyShopReview(props.catalogue, props.collections, await liveShopReview(cnShopReview ?? null, props.catalogue)) }),
});
