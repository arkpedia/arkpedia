import { loadRelease, readReleaseSource } from '@/lib/content/release';
import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { scheduledEventRewards, type EventRewardTables } from './eventRewardsServer';
import type { BacklogSources, PullEventReward, UpcomingBanner } from './pulls';

export type ReleasedPlanner = {
  __contentRelease?: { release: string };
  scheduledEvents: PullEventReward[];
  scheduledBanners: UpcomingBanner[];
  backlogSources: BacklogSources;
};

/** Older /pulls exports omitted calendar projections. Rebuild the missing
 * amounts from that exact release's verified tables and exported calendar.
 * Once the export carries event timing, there is nothing to fetch. */
export async function compatiblePlannerEvents(props: ReleasedPlanner) {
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
  const scheduledEvents = scheduledEventRewards(schedule.events, props.backlogSources, tables, schedule.eventRows);
  return { scheduledBanners, scheduledEvents, events: schedule.events, rewards: tables.rewards };
}
