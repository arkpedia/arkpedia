import { createContext, useContext, useEffect } from 'react';
import { LIVE_ORIGIN, PREVIEW_ORIGIN } from '@/lib/release-queue/types';

export const DashboardRequest = createContext<typeof fetch | null>(null);

export function publicSiteOrigin(sample = false): string {
  if (sample) return PREVIEW_ORIGIN;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') return window.location.origin;
    if (host.includes('preview') || host.includes('staging')) return PREVIEW_ORIGIN;
  }
  return LIVE_ORIGIN;
}

export function useDashboardRequest() {
  return useContext(DashboardRequest) ?? fetch;
}

export async function readDashboardJson<T = Record<string, unknown>>(response: Response): Promise<T | null> {
  return (await response.json().catch(() => null)) as T | null;
}

export function dashboardErrorMessage(response: Response, body: unknown, fallback: string): string {
  const apiError = body && typeof body === 'object' && 'error' in body && typeof (body as { error?: unknown }).error === 'string'
    ? (body as { error: string }).error.trim()
    : '';
  if (apiError) return apiError;
  if (response.status === 403) {
    return 'Admin session expired or access was denied. Reload the page to sign in again.';
  }
  if (response.status === 415) {
    return 'Unsupported request format (HTTP 415). Reload and try again.';
  }
  if (response.status >= 500) {
    return `${fallback} (HTTP ${response.status}).`;
  }
  return fallback;
}

export function useUnsavedChangesGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_NO_TZ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

export function formatLocalTimePreview(isoOrUtc: string): string | null {
  const trimmed = isoOrUtc.trim();
  if (!trimmed) return null;
  let normalized = trimmed;
  if (DATE_ONLY.test(trimmed)) normalized = `${trimmed}T00:00:00Z`;
  else if (DATETIME_NO_TZ.test(trimmed)) normalized = `${trimmed}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return null;
  const local = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZoneName: 'short',
  }).format(date);
  const utc = `${new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date)} UTC`;
  return `Local: ${local} · UTC: ${utc}`;
}
