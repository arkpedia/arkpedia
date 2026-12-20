import type { R2Bucket } from '@cloudflare/workers-types';

export type PageGeneration =
  | { generation: string; release: string; sweep?: number; absent?: never }
  | { generation: string; absent: true; release?: never; sweep?: never };
export interface RefreshState {
  version?: 2;
  release?: string;
  refreshed?: boolean;
  seenAt?: number;
  refreshedAt?: number;
  build?: string;
  pages?: Record<string, Record<string, PageGeneration>>;
  planner?: { id: string; at: number; remaining: string[] };
}
export declare const STATE_KEY: string;
export declare function readRefreshState(bucket: R2Bucket): Promise<{ state: RefreshState; etag: string | null }>;
export declare function updateRefreshState(bucket: R2Bucket, change: (state: RefreshState) => RefreshState | undefined): Promise<RefreshState>;
