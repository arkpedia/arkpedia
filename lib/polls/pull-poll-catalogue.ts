import { loadRelease, readPageProps } from '@/lib/content/release';
import type { UpcomingBanner } from '@/lib/pulls/pulls';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { pollBanners, pollWindow, type PollBanner } from './pull-poll';

type Release = NonNullable<Awaited<ReturnType<typeof loadRelease>>>;

/** Preserve every published poll ID and operator, including historic votes. */
export function alignPollWindows(cards: PollBanner[], banners: UpcomingBanner[]) {
  const byPool = new Map(banners.filter(b => b.poolId).map(b => [b.poolId, b]));
  const byName = new Map(banners.flatMap(b => [b.name, ...(b.aliases ?? [])].map(name => [name, b] as const)));
  return cards.map(card => {
    if (card.artwork) return card;
    const banner = byPool.get(card.id) ?? byName.get(card.name);
    return banner ? { ...card, ...pollWindow(banner) } : card;
  });
}

export async function compatiblePollBanners(cards: PollBanner[], page: object, loaded?: Release) {
  const id = (page as { __contentRelease?: { release: string } }).__contentRelease?.release;
  if (!id || cards.every(card => card.artwork || card.releaseTiming)) return cards;
  const schedule = await readReleasedSchedule(page, loaded);
  return schedule ? alignPollWindows(cards, schedule.scheduledBanners) : cards;
}

/** API validation uses the ballot the page actually published. For older
 * releases without that page, reconstruct it from their planner and simulator. */
export async function pullPollCatalogue() {
  if (process.env.ARKPEDIA_EXPORT_CONTENT !== '1') {
    const release = await loadRelease();
    if (release?.manifest.pages['/polls/pull-or-skip']) {
      const page = await readPageProps(release, '/polls/pull-or-skip');
      if (!Array.isArray(page?.banners)) throw Error('The banner catalogue is unavailable. Please try again.');
      const __contentRelease = release.context;
      return { banners: await compatiblePollBanners(page.banners, { __contentRelease }, release), __contentRelease };
    }
    if (release) {
      const schedule = await readReleasedSchedule({}, release);
      if (schedule) return { banners: pollBanners(schedule.scheduledBanners, schedule.banners), __contentRelease: release.context };
      // A release predating /schedule can only supply its own published clocks.
      const planner = await readPageProps(release, '/pulls');
      const simulator = await readPageProps(release, '/gacha');
      if (Array.isArray(planner?.scheduledBanners) && Array.isArray(simulator?.banners)) {
        return { banners: pollBanners(planner.scheduledBanners, simulator.banners as HeadhuntingBanner[]), __contentRelease: release.context };
      }
      throw Error('The banner catalogue is unavailable. Please try again.');
    }
  }
  // The Worker must never validate votes against a different deployment's records.
  if (process.env.ARKPEDIA_WORKER !== '1') {
    const { getPullSchedule } = await import('@/lib/pulls/schedule');
    const { getCanonicalSchedule } = await import('@/lib/schedule/canonicalServer');
    return { banners: pollBanners(getPullSchedule(), getCanonicalSchedule().banners) };
  }
  throw Error('The banner catalogue is unavailable. Please try again.');
}

export async function pullPollPageCatalogue() {
  // Only withContentPage can mark a page as served from a published export.
  const { banners } = await pullPollCatalogue();
  return { banners, portraits: await pullPollPortraits(banners) };
}
export async function pullPollPortraits(banners:import('./pull-poll').PollBanner[]){
  const {communityOperators}=await import('@/lib/community/catalogues');
  const names=new Set(banners.flatMap(b=>b.operators));
  return Object.fromEntries((await communityOperators()).filter(op=>names.has(op.name)).map(op=>[op.name,{icon:op.icon,rarity:op.rarity,charIds:op.charIds,art:op.art}]));
}
