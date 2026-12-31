import { readDataTable } from '@/lib/content/dataTable';
import { confirmedGlobalRange, getBannerForEvent, type HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { getFeaturedOperatorRates, splitEventBannerRates } from '@/lib/gacha/eventBannerRates';
import { albumCoverPath, type RawAlbum } from '@/lib/music/albumsData';
import { foldCharacterName } from '@/lib/music/albumsDataServer';
import { msrTrackId } from '@/lib/music/trackId';
import { eventMusic, eventMusicKey } from '@/lib/music/pageMusic';
import { pageMusicTable } from '@/lib/music/pageMusicServer';
import { getAllOperators } from '@/lib/operators/operators';
import { eventWelfareOperators, withWelfareEventLinks, type FreeReward } from '@/lib/pulls/freeRewards';
import { parseGameWindow } from '@/lib/schedule/gameWindow';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import type { EventAlbumIndex, EventAlbum } from './eventAlbums';
import { isRerun } from './eventName.mjs';
import { loadAllEventYears, type EventStoresFile } from './loadEventsData';
import type { EventRewardsFile } from './tableRewards';

const titleKey = (name: string) => eventMusicKey(name).normalize('NFD').replace(/\p{M}/gu, '');
const albumKey = (name: string) => titleKey(name.replace(/(?<![a-z])ost$/i, ''));

function debutOperators(event: ScheduleEvent, banners: HeadhuntingBanner[], releases: Map<string, string>) {
  const day = confirmedGlobalRange(event.global)?.slice(0, 10);
  const cn = event.cn?.dateRange?.slice(0, 10);
  let banner = getBannerForEvent(event.name, confirmedGlobalRange(event.global), banners);
  const rerun = isRerun(event.name);
  // A new operator can debut on an event rerun (Thorns). Require both opening days
  // and the operator's own debut, without associating a returning pool with the event.
  if (!banner && rerun && cn && day) {
    const matches = banners.filter(b => !b.linked_event && !b.global_date_estimated
      && ['featured', 'limited'].includes(b.pull_type) && !isRerun(b.name)
      && b.global_date?.startsWith(day) && b.cn_date?.startsWith(cn));
    if (matches.length === 1) banner = matches[0];
  }
  if (!banner || isRerun(banner.name) || !['featured', 'limited'].includes(banner.pull_type)) return [];
  const names = splitEventBannerRates(getFeaturedOperatorRates(banner)).featured.map(op => op.name);
  if (!rerun && (banner.linked_event || (cn && cn === banner.cn_date?.slice(0, 10)))) return names;
  // Global launches can coincide by accident. For a staggered CN opening (Blaze),
  // require the entire CN banner within the event as well as an exact Global debut.
  if (!rerun) {
    const story = parseGameWindow(event.cn?.dateRange, {}, 'cn');
    const pool = parseGameWindow(banner.cn_date, {}, 'cn');
    if (!story || !pool || pool.start < story.start || pool.end > story.end) return [];
  }
  return day ? names.filter(name => releases.get(name) === day) : [];
}

export function buildEventAlbums(albums: readonly RawAlbum[]): EventAlbumIndex {
  const soundtracks = new Map<string, EventAlbum[]>();
  const eps = new Map<string, EventAlbum[]>();
  const cc = new Map<string, EventAlbum>();
  for (const album of albums) {
    if (album.game || !album.songs?.length) continue;
    const trackIds = album.songs.map(song => song.videoId || msrTrackId(song.songId));
    const link = { id: album.albumId, title: (album.albumAltName || album.albumName).trim(), cover: albumCoverPath(album), trackIds };
    const categories = album.albumCategory ?? [];
    if (categories.includes('Operator EP')) {
      for (const name of album.characters ?? []) {
        const key = foldCharacterName(name);
        eps.set(key, [...(eps.get(key) ?? []), link]);
      }
      continue;
    }
    // CC has compilation soundtracks shared across seasons. Other events often
    // reuse a lobby track from another event entirely, so require a title match.
    if (categories.includes('Contingency Contract')) for (const song of album.songs) cc.set(song.songId, link);
    if (categories.length && !categories.some(category => category.endsWith(' OST'))) continue;
    for (const title of [album.albumName, album.albumAltName, ...(album.origin ?? [])]) {
      if (!title) continue;
      const key = albumKey(title);
      soundtracks.set(key, [...(soundtracks.get(key) ?? []), link]);
    }
  }

  function addEps(links: Map<string, EventAlbum>, lineup: string[]) {
    for (const operator of lineup) {
      for (const album of eps.get(foldCharacterName(operator)) ?? []) {
        if (!links.has(album.id)) links.set(album.id, { ...album, operator });
      }
    }
  }

  const stores = readDataTable<EventStoresFile>('event-stores.json').events;
  const rewards = readDataTable<EventRewardsFile>('event-rewards.json').events;
  const banners = readDataTable<HeadhuntingBanner[]>('headhunting_banners.json');
  const operators = getAllOperators();
  const releases = new Map(operators.map(op => [op.name, op.characterInfo?.['Release Date'] ?? '']));
  const events = loadAllEventYears() as ScheduleEvent[];
  const welfareRewards = withWelfareEventLinks(readDataTable<{ rewards: FreeReward[] }>('free-rewards.json').rewards, events);
  const lobbies = pageMusicTable();
  const result: EventAlbumIndex = Object.create(null);
  for (const event of events) {
    const { name } = event;
    if (isRerun(name)) continue;
    const links = new Map<string, EventAlbum>();
    const store = stores[name];
    const lobby = eventMusic(name, lobbies);
    const titles = [name, ...(lobby?.names.filter(alias => /\p{Script=Han}/u.test(alias)) ?? [])];
    // Untranslated CN releases can have only the store's original title. Do not
    // override a translated album's own identity with a shared store name.
    if (store?.region === 'CN' && store.page) {
      for (const album of soundtracks.get(titleKey(store.page)) ?? []) {
        if (albumKey(album.title) === titleKey(store.page)) links.set(album.id, album);
      }
    }
    for (const title of titles) {
      for (const album of soundtracks.get(titleKey(title)) ?? []) links.set(album.id, album);
    }
    const compilation = lobby?.cid && cc.get(lobby.cid);
    if (compilation) links.set(compilation.id, compilation);
    const lineup = debutOperators(event, banners, releases);
    lineup.push(...eventWelfareOperators(welfareRewards, `/events/${encodeURIComponent(name)}`).map(op => op.name));
    for (const op of operators) {
      const welfare = typeof op.howToObtain === 'object' && op.howToObtain?.Welfare;
      if (welfare && typeof welfare === 'object' && welfare['Unlock Type'] !== 'Purchase Vouchers'
        && welfare['Unlock Location'] && titleKey(welfare['Unlock Location']) === titleKey(name)) lineup.push(op.name);
    }
    // New CN operators can already be mission rewards before the welfare field is filled.
    for (const group of rewards[name]?.groups ?? []) {
      if (group.kind === 'missions') for (const item of group.items) if (item.kind === 'operator') lineup.push(item.name);
    }
    addEps(links, lineup);
    if (links.size) result[eventMusicKey(name)] = [...links.values()];
  }
  // Some reruns omit the original subtitle, e.g. Ideal City: Endless Carnival.
  for (const event of events) {
    const { name } = event;
    if (!isRerun(name)) continue;
    const key = eventMusicKey(name);
    const original = result[key] ?? eventMusic(name, lobbies)?.names.map(alias => result[eventMusicKey(alias)]).find(Boolean);
    if (original) result[key] = original;
    const lineup = debutOperators(event, banners, releases);
    if (lineup.length) {
      const links = new Map(original?.map(album => [album.id, album]));
      addEps(links, lineup);
      if (links.size > (original?.length ?? 0)) result[name] = [...links.values()];
    }
  }
  return result;
}
