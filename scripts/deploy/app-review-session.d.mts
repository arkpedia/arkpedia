export const REVIEW_PATH: string;
export const REVIEW_ADMIN: string;
export function reviewKey(token: string, source: string): string;
export function signReview(key: string, origin: string, kind: 'ticket' | 'session', path: string, seconds: number): Promise<string>;
export function verifyReview(ticket: unknown, key: unknown, origin: string, kind: 'ticket' | 'session'): Promise<string | null>;
