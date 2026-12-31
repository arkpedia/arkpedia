import { compileEventRewardNotices, compileLoginOrundum } from './eventOrundumServer';
import { compatiblePlannerEvents, type ReleasedPlanner } from './releasedPlannerEvents';
import { withRerunDetails } from './schedule';

export async function compatiblePlannerRewards(props: ReleasedPlanner) {
  const current = await compatiblePlannerEvents(props);
  if (!current) return;
  const { scheduledBanners } = current;
  if (!current.scheduledEvents) return { scheduledBanners };
  const { events, rewards } = current;
  const scheduledEvents = withRerunDetails(current.scheduledEvents);
  const loginOrundum = compileLoginOrundum(events, rewards);
  const eventRewardNotices = compileEventRewardNotices(events, rewards, loginOrundum);
  return { scheduledBanners, scheduledEvents, loginOrundum, eventRewardNotices };
}
