import { rerunOriginalStages, type BacklogSources, type PullEventReward } from './pulls';
import type { FreeReward } from './freeRewards';

/** Keep every stage a reader can clear, exclude or manually untick. The Pull
 * Planner also checks the original stages for each rerun, including stages
 * outside today's permanent catalogue. Unknown costs stay absent. */
export function backlogWithStageCosts(backlog: BacklogSources, events: readonly Pick<PullEventReward, 'cnAct'>[] = []): BacklogSources {
  const costs = backlog.stageSanity;
  if (!costs) return backlog;
  const stages = new Set([...backlog.chapters, ...backlog.playable].flatMap(item => item.stages ?? []));
  for (const item of [...backlog.resources, ...backlog.annihilation]) stages.add(item.id.slice(item.id.indexOf(':') + 1));
  for (const event of events) for (const id of rerunOriginalStages(event, costs)) stages.add(id);
  return { ...backlog, stageSanity: Object.fromEntries(Object.entries(costs).filter(([id]) => stages.has(id))) };
}

export interface TrackerBacklog extends BacklogSources {
  /** Both sets of forecast rewards are already in the tracker's full list. */
  sharedForecast?: true;
}

function forecastRewards(rewards: readonly FreeReward[]) {
  const forecast = rewards.filter(reward => reward.forecast);
  const freeRewards = forecast.filter(reward => !reward.beginner || reward.beginner.current);
  const beginnerRewards = forecast.filter(reward => reward.beginner && !reward.beginner.current);
  return { freeRewards, ...(beginnerRewards.length ? { beginnerRewards } : {}) };
}

/** A previous release can carry a different backlog, including historic
 * beginner programmes. Only share rows if the contents AND order agree. */
export function trackerBacklogData(backlog: BacklogSources, rewards: readonly FreeReward[]): TrackerBacklog {
  const selected = backlogWithStageCosts(backlog);
  const { freeRewards, beginnerRewards, ...stages } = selected;
  if (freeRewards?.length && JSON.stringify({ freeRewards, beginnerRewards }) === JSON.stringify(forecastRewards(rewards))) {
    return { ...stages, sharedForecast: true };
  }
  return selected;
}

export function restoreTrackerBacklog(backlog: TrackerBacklog, rewards: readonly FreeReward[]): BacklogSources {
  if (!backlog.sharedForecast) return backlog;
  const { sharedForecast: _shared, ...stages } = backlog;
  return { ...stages, ...forecastRewards(rewards) };
}
