import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import type { BacklogSources } from './pulls';

/** The tracker and planner share this section of the response. Keep older
 * missing lists and the tracker's existing shared-forecast flag intact. */
export function packBacklogPage<P extends { backlogSources: BacklogSources }>(props: P) {
  if (!props.backlogSources) return props;
  const backlogSources = packPageProps(props.backlogSources, ['freeRewards', 'paradox', 'playable', 'chapters']);
  return { ...props, backlogSources };
}

export type BacklogPage = { backlogSources: BacklogSources | PackedPage };

export function restoreBacklogPage<P extends BacklogPage>(props: P) {
  if (!props.backlogSources || !('__rowFields' in props.backlogSources)) return props;
  const backlogSources = unpackPageProps<BacklogSources>(props.backlogSources);
  return { ...props, backlogSources };
}
