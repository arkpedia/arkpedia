import type { ReleaseCommand, ReleaseQueueData } from '@/lib/release-queue/types';
import { dashboardErrorMessage, readDashboardJson } from './DashboardRequest';

export interface ReleaseQueueClient {
  load(signal?: AbortSignal): Promise<ReleaseQueueData>;
  send(command: ReleaseCommand): Promise<ReleaseQueueData>;
}

async function readReleaseQueue(response: Response): Promise<ReleaseQueueData> {
  const data = await readDashboardJson<ReleaseQueueData>(response);
  if (!response.ok || !data) throw Error(dashboardErrorMessage(response, data, 'The release queue is unavailable.'));
  return data;
}

export function createAdminClient(request: typeof fetch): ReleaseQueueClient {
  return {
    load: async signal => readReleaseQueue(await request('/api/dashboard/releases', { cache: 'no-store', signal })),
    send: async command => readReleaseQueue(await request('/api/dashboard/releases', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
    })),
  };
}
