import { createContext, useContext } from 'react';
import { eventEntranceDefinition, resolveEntrance, type EventEntrance } from './eventEntrance';
import type { GameServer } from '@/lib/time/servers.mjs';

export const EventEntranceContext = createContext<{ holding: boolean; lobby: EventEntrance | null; lobbyReleased: boolean }>({
  holding: false, lobby: null, lobbyReleased: false,
});
export const EventReplayContext = createContext<{
  replay: (entry: EventEntrance, trigger: HTMLElement) => void;
  warm: (entry: EventEntrance) => void;
  failed: string | null;
} | null>(null);
export const EventEntranceLandingContext = createContext<EventEntrance | null>(null);

/** Only the reviewed recording for the active entrance can prepare and start early. */
export function useEventEntranceAudio(folder?: string, officialCid?: string) {
  const { holding, lobby, lobbyReleased } = useContext(EventEntranceContext);
  const lobbyCid = lobby?.folder === folder ? lobby?.lobbyMusicDuringEntrance?.cid : undefined;
  return { hold: holding && !(lobbyReleased && officialCid && lobbyCid === officialCid), lobbyCid };
}

export function useEventEntranceArt(name: string, server: GameServer): EventEntrance | null {
  const opened = useContext(EventEntranceLandingContext);
  const definition = eventEntranceDefinition(name, server);
  return opened && definition && opened.id === definition.id
    ? opened : resolveEntrance(definition, server, null);
}
