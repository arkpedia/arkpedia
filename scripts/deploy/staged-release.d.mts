export const WORKER_VERSION: RegExp;
export function releaseReviewOrigin(value: unknown): string | null;
export interface ReleaseReceipt {
  source: string;
  fingerprint: string;
  checkRun: number;
  previousVersion: string;
  reviewOrigin?: string;
}
export function releaseMessage(owner: ReleaseReceipt): string;
export function releaseReceipt(message: unknown): ReleaseReceipt | null;
