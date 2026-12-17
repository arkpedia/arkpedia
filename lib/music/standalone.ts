import type { StandaloneAction, StandaloneCommand, StandaloneKeys, StandaloneSettings, StandaloneState, StandaloneView } from './standaloneProtocol';

export class StandaloneError extends Error {
  constructor(public readonly status: number) { super('Standalone music request failed'); }
}

async function send<T>(body: object): Promise<T> {
  const response = await fetch('/api/music/standalone', {
    method: 'POST', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new StandaloneError(response.status);
  return response.json();
}

export function startStandalone(settings: StandaloneSettings) {
  return send<StandaloneKeys>({ action: 'start', settings });
}

export function readStandalone(dock: string, includeSettings = true, version?: number) {
  return send<StandaloneView>({ action: 'read', dock, includeSettings, version });
}

export async function commandStandalone(dock: string, command: StandaloneAction, version: number) {
  const { seq } = await send<{ seq: number }>({ action: 'command', dock, command, version });
  return seq;
}

export async function replaceStandalone(dock: string, settings: StandaloneSettings) {
  await send({ action: 'replace', dock, settings });
}

export async function stopStandalone(dock: string) {
  await send({ action: 'stop', dock });
}

export function loadStandalone(source: string) {
  return send<{ settings: StandaloneSettings; state: StandaloneState; ack: number; lease: string }>({ action: 'load', source });
}

export function syncStandalone(source: string, lease: string, state: StandaloneState, ack: number) {
  return send<{ commands: StandaloneCommand[] }>({ action: 'sync', source, lease, state, ack });
}
