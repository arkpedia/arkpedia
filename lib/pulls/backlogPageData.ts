import { rerunOriginalStages, type BacklogSources, type PullEventReward } from './pulls';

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
