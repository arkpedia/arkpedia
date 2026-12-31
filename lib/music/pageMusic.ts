import { eventTitle } from '@/lib/events/eventName.mjs';

/** Page themes have no queue of their own. Only reviewed lobby recordings qualify. */
export type LobbyChoice = { cid: string; variant: string };
export type PageMusicTable = { names: string[]; choices?: LobbyChoice[]; cid?: string; videoId?: string }[];
// Older page tables kept just the first lobby ID. Preserve the reviewed UI choices
// for those IDs until the corresponding content cut includes its own choices.
// Near Light also permits three stage tracks in Sound of Alley, without changing
// their roles for Music Guesser. https://prts.wiki/id/20965#bat_kazimierz2_1
const menuChoices: Record<string, LobbyChoice[]> = {
  '125091': [
    { cid: '125091', variant: 'The Grand Knight Territory' }, { cid: '697642', variant: "Knights' Day" },
    { cid: '953900', variant: 'Dreadnought' }, { cid: '048729', variant: 'The Grand Duel' },
  ],
  '461192': [
    { cid: '461192', variant: 'Alive Until Sunset' }, { cid: '953920', variant: 'Emperor' }, { cid: '125019', variant: 'DDD' },
  ],
  '048708': [{ cid: '048708', variant: 'day' }, { cid: '306816', variant: 'night' }],
  '953948': [{ cid: '953948', variant: 'vocal' }, { cid: '779452', variant: 'instrumental' }],
};
export const eventMusicKey = (value: string) => eventTitle(value).replace(/\s*(?:[-–:]\s*)?\(?rerun\)?$/i, '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function eventMusic(name: string, table: PageMusicTable) {
  const key = eventMusicKey(name);
  const event = table.find(row => row.names.some(alias => eventMusicKey(alias) === key));
  if (!event?.cid || event.choices || !Object.hasOwn(menuChoices, event.cid)) return event;
  return { ...event, choices: menuChoices[event.cid] };
}
export function eventMusicId(name: string, table: PageMusicTable): string | null {
  const match = eventMusic(name, table);
  return match?.videoId ?? match?.cid ?? null;
}

// Default “Vision” menu, m_sys_void: https://arknights.wiki.gg/wiki/Soundtrack/BGM/Interface
export const HOME_MUSIC_CID = '232202';
export const MAIN_AUDIO_START = 'arkpedia:main-audio-start';
