import { createContext, useContext, useEffect, useState } from 'react';
import { eventEntranceDefinition, nextEntranceBoundary, resolveEntrance, type EventEntrance } from './eventEntrance';
import type { GameServer } from '@/lib/time/servers.mjs';

export const EventEntranceContext = createContext<{ holding: boolean; lobby: EventEntrance | null; lobbyReleased: boolean }>({
  holding: false, lobby: null, lobbyReleased: false,
});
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
  const timeWindow = definition?.dayNight;
  const [clock, setClock] = useState<{ now: number; server: GameServer; name: string } | null>(null);
  useEffect(() => {
    if (!timeWindow) return;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const current = Date.now();
      setClock({ now: current, server, name });
      timer = setTimeout(refresh, nextEntranceBoundary(current, server, timeWindow) - current);
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [name, server, timeWindow]);

  // A link activation pins the variant through playback and docking, even at a clock boundary.
  return opened && definition && opened.id === definition.id && opened.rerun === definition.rerun
    ? opened : resolveEntrance(definition, server, clock?.server === server && clock.name === name ? clock.now : null);
}
