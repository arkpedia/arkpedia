import type { MediaDelivery, MediaDeliveryMaps } from './mediaDelivery.mjs';
export interface ReadyPin { repository: string; revision: string }
export interface ValidatedReadiness extends ReadyPin {
  version: 1;
  files: number;
  bytes: number;
  shards: Record<string, string>;
  references?: ReadyPin[];
  native?: MediaDelivery;
  media?: MediaDeliveryMaps;
}
export declare const MAX_READY_BYTES: number;
export declare const MAX_READY_PINS: number;
export function readyIdentity(pin: ReadyPin): string;
export function mediaEvidence(native?: MediaDelivery): string;
export function validateReadiness(value: unknown, repository: string, revision: string): ValidatedReadiness;
