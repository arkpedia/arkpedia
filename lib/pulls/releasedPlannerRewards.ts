import { loadRelease, readReleaseSource } from '@/lib/content/release';
import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { compileEventRewardNotices, compileLoginOrundum } from './eventOrundumServer';
import type { EventRewardTables } from './eventRewardsServer';
import type { BacklogSources, PullEventReward, UpcomingBanner } from './pulls';
import { resolvePullEventSchedule } from './schedule';

/** Older /pulls exports omitted calendar projections. Rebuild the missing
 * amounts from that exact release's verified tables and exported calendar.
 * Once the export carries event timing, there is nothing to fetch. */
export async function compatiblePlannerRewards(props: {
  __contentRelease?: { release: string };
  scheduledEvents: PullEventReward[];
  scheduledBanners: UpcomingBanner[];
  backlogSources: BacklogSources;
}) {
  if (!props.__contentRelease || props.scheduledEvents.some(row => row.releaseTiming)) return;
  const release = await loadRelease();
  if (!release || release.context.release !== props.__contentRelease.release) return;
  const schedule = await readReleasedSchedule(props, release);
  if (!schedule) return;
  const { scheduledBanners } = schedule;
  if (!props.backlogSources) return { scheduledBanners };
  const [rewards, stores] = await Promise.all([
    readReleaseSource('event-rewards.json', 5_000_000, true, release),
    readReleaseSource('event-stores.json', 4_000_000, true, release),
  ]);
  if (!rewards || !stores || !schedule.eventRows.some(row => Number.isFinite(row.end))) return { scheduledBanners };
  const tables = { rewards, stores } as EventRewardTables;
  const scheduledEvents = resolvePullEventSchedule(schedule.events, props.backlogSources, tables, schedule.eventRows);
  const loginOrundum = compileLoginOrundum(schedule.events, tables.rewards);
  const eventRewardNotices = compileEventRewardNotices(schedule.events, tables.rewards, loginOrundum);
  return { scheduledBanners, scheduledEvents, loginOrundum, eventRewardNotices };
}
