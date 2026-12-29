import fs from 'node:fs';
import { narrativeArtwork, type StoryLink } from '../../endfield/lib/operatorStories';
import { readCalendar } from '../../endfield/lib/calendar';
import { readRecord } from '../../endfield/lib/files';
import path from 'node:path';
import { ENDFIELD_PREVIEWS, isEndfieldDetails, type EndfieldPreviews } from '../../lib/tier-list/endfieldPreview';
import { DIRECTORY_PATH, type OperatorDirectory } from '../../lib/operators/operatorDirectory';
import { buildTechniqueDirectory } from '../../lib/techniques/buildTechniqueGroups';
import { temporaryIdentity, temporaryRecruits } from '../../lib/operators/temporaryOperators';
import { getAllOperators, getTemporaryOperators } from '../../lib/operators/operators';
import { getSkillList } from '../../lib/operators/operatorTypes';
import { baseSkillDisplayName, getBaseSkillIconPath, getSkillIconPath } from '../../lib/operators/operatorIconPaths';
import { getOperatorIconPath } from '../../lib/operators/operatorIcon';
import map from '../../data/game-account-map.json';
import banners from '../../data/headhunting_banners.json';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import type { RegionalSchedules } from '../../lib/time/regional';
import { ownershipSince } from '../lib/community-debut';
import { portraitStatus } from '../../lib/operators/operatorPortrait';
import { FINAL_STATS_ROWS } from '../../lib/results/finalPollResults';
import { getAllSkins,skinImagePath } from '../../lib/skins/skins';
import { friendOperators } from '../../lib/account/friendCatalogue';
import { portraitPath } from '../../lib/account/portraits';
import type { GameAccountMap } from '../../lib/planner/gameAccount';
import { buildOperatorNameAliases } from '../lib/operator-name-aliases';
import { OPERATOR_NAME_ALIASES_VERSION } from '../../lib/operators/operatorSearch';
import { rosterMetadata } from '../../lib/operators/rosterMetadata';
import { publicFileExists, publicFiles } from '../../lib/assets/publicAssets';
import { bundledStoryLibrary } from '../../lib/story/storyMapData';
import { loadAllEventYears } from '../../lib/events/loadEventsData';
import { eventTitle, isRerun } from '../../lib/events/eventName.mjs';
import {
  archetypeItemId, artPath, baseSkillPath,
  efBossIconPath, efBossItemId, efCharStoryItemId,
  efGamemodeArtPath, efGamemodeItemId, efMapArtPath, efMapItemId,
  efMusicItemId, efOperatorIconPath, efOperatorItemId, efPatchItemId, efStoryItemId,
  enemyIconPath, enemyItemId, eventItemId, factionItemId, gamemodeItemId, npcItemId,
  skillPath, storyArtPath, storyItemId, TIER_ART_STAGES,
  type TierCatalogue, type TierCatalogueOperator,
} from '../../lib/tier-list/catalogue';

const operators = getAllOperators();
const aliases = buildOperatorNameAliases(operators);
const records = getTemporaryOperators();
const directory: OperatorDirectory = {
  records,
  related: operators.map(({ name, branch, rarity, portraitPending }) => ({ name, branch, rarity, portraitPending })),
  passive: buildTechniqueDirectory().find(group => group.name === 'Passive') ?? null,
};
fs.mkdirSync(path.dirname('public/' + DIRECTORY_PATH), { recursive: true });
fs.writeFileSync('public/' + DIRECTORY_PATH, JSON.stringify(directory));
const output = {
  operatorNameAliasesVersion: OPERATOR_NAME_ALIASES_VERSION,
  temporary: temporaryRecruits(records, operators).map(temporaryIdentity),
  operators: operators.map((operator) => ({
    name: operator.name,
    rarity: operator.rarity,
    ...(aliases[operator.name].length ? { aliases: aliases[operator.name] } : {}),
    // No release state: the header search draws a record from its name, rarity and
    // portraitStatus. An isFuture judged when this file was built used to sit here, frozen
    // until the next build, and nothing read it.
    ...portraitStatus(operator),
    ...(operator.sourceRegion ? { sourceRegion: operator.sourceRegion } : {}),
  })),
};

const destination = path.join(process.cwd(), 'public/operator-search.json');
fs.writeFileSync(destination, `${JSON.stringify(output)}\n`);
console.log(`Wrote ${output.operators.length} operator search records to ${destination}`);

// Compact server-bundled fallback for a statistics page missing from an older release.
// `art` is the illustration the statistics page draws behind a ranking (the Elite 2 art,
// else the base art), resolved here against the published asset index so a missing file
// warns at build time rather than 404ing on the page; null when the operator has neither.
const artFor = (op: { name: string; rarity: number | null }) => {
  const art = skinImagePath(op.name, 'Elite 2', op.rarity) ?? skinImagePath(op.name, 'Base', op.rarity);
  if (!art) console.warn(`[community catalogue] no illustration found for "${op.name}" (Elite 2 or Base) in any rarity's skins folder`);
  return art;
};
// `noPortrait`: the game's portrait (profile-portraits/) is not in the index, as an operator's is
// not until the image repository's sync takes it. The home page's featured operators draw the icon instead.
const regional = JSON.parse(fs.readFileSync('data/regional-schedules.json', 'utf8')) as RegionalSchedules;
fs.writeFileSync(path.join(process.cwd(), 'data/community-operator-catalogue.json'), JSON.stringify(operators.map(op=>{
  const charIds=Object.entries(map.chars).filter(([,v])=>v.name===op.name).map(([id])=>id);
  return {
  name:op.name,charIds,...(charIds[0]&&!publicFileExists(portraitPath(`${charIds[0]}#1`))?{noPortrait:true}:{}),
  rarity:op.rarity??0,className:op.class??'',...(op.branch?{branch:op.branch}:{}),icon:getOperatorIconPath(op),skills:getSkillList(op).length,skillIcons:getSkillList(op).map(skill=>skill.icon || getSkillIconPath(op.name,skill.name)),art:artFor(op),
  roster:rosterMetadata(op),ownershipSince:ownershipSince(op,banners as HeadhuntingBanner[],regional),
};}))+'\n');

// Polls can be Preview-only and absent from the published content release. Bundle
// their public catalogue so runtime fallback never scans unavailable source files.
const skins=getAllSkins().filter(skin=>skin.skinId&&skin.model).map(skin=>({id:skin.skinId!,name:skin.name,operator:skin.model!,image:skin.image,aliases:skin.searchAliases??[]})).sort((a,b)=>a.operator.localeCompare(b.operator)||a.name.localeCompare(b.name));
const byId=new Map(skins.map(skin=>[skin.id,skin]));
const featured=['char_1028_texas2@epoque#36','char_350_surtr@ambienceSynesthesia#6','char_103_angel@sale#8'];
const showcase=featured.flatMap(id=>{const skin=byId.get(id);return skin?.image?[{image:skin.image,name:skin.name,operator:skin.operator}]:[];});
const rarity=new Map(operators.map(op=>[op.name,op.rarity]));
const powerLeaders=[...FINAL_STATS_ROWS].sort((a,b)=>b.mean-a.mean).slice(0,3);
const previousLeaders=powerLeaders.map(row=>{
  const image=skinImagePath(row.operator_name,'Elite 2',rarity.get(row.operator_name)??null)??skinImagePath(row.operator_name,'Base',rarity.get(row.operator_name)??null);
  const rank=powerLeaders.findIndex(other=>other.mean===row.mean)+1;
  return {id:row.operator_name,name:row.operator_name,image,rank,mean:row.mean};
});
const previousArt=previousLeaders.flatMap(row=>row.image?[row.image]:[]);
fs.writeFileSync(path.join(process.cwd(),'data/community-poll-catalogue.json'),JSON.stringify({skins,showcase,previousArt,previousLeaders})+'\n');

// Account tabs need the same complete collection catalogue when an older release
// lacks /account. Keep runtime fallback independent of raw operator/voice files.
fs.writeFileSync(path.join(process.cwd(),'data/account-catalogue.json'),JSON.stringify({
  operators:friendOperators(map as GameAccountMap,operators),
  skins:getAllSkins().flatMap(skin=>skin.skinId?[{id:skin.skinId,name:skin.name,model:skin.model,series:skin.series,image:skin.image}]:[]),
})+'\n');

// The Tier List maker's art (lib/tier-list/catalogue.ts): every operator portrait,
// promotion illustration, outfit illustration, skill icon and base skill icon the asset index holds. Each path is checked here because none of the
// three lookups is guarded at render: a missing file is a blank tile, so it is left out,
// with a warning for the ones a published operator should have. No server filter: art that
// exists is offered, whichever region the record came from.
const published = (file: string | null | undefined): file is string => { try { return !!file && publicFileExists(decodeURIComponent(file)); } catch { return false; } };
// A path the names already give is left out of the file (lib/tier-list/catalogue.ts derives it).
const lean = (image: string, derived: string): [] | [string] => (image === derived ? [] : [image]);
const tierIds = new Set<string>();
const tierId = (id: string) => { if (!id || tierIds.has(id)) throw new Error(`[tier list catalogue] duplicate or empty item id "${id}"`); tierIds.add(id); return id; };
const skinsByModel = new Map<string, ReturnType<typeof getAllSkins>>();
for (const skin of getAllSkins()) if (skin.model && skin.skinId) skinsByModel.set(skin.model, [...(skinsByModel.get(skin.model) ?? []), skin]);
const tierOperators: TierCatalogueOperator[] = operators.flatMap((op) => {
  if (!op.rarity) return [];
  // Item ids travel in shared links, so they are the game's own (char_...), never our English name.
  if (!/^char_\d+_\w+$/.test(op.internalName ?? '')) throw new Error(`[tier list catalogue] "${op.name}" has no game id (internalName) to build its item ids from`);
  const id = tierId(op.internalName!);
  const icon = op.portraitPending ? null : getOperatorIconPath(op);
  if (icon && !published(icon)) throw new Error(`[tier list catalogue] ${op.name}'s portrait ${icon} is not in the asset index, and portraitPending does not say so`);
  const art = TIER_ART_STAGES.filter((stage) => published(artPath(op.name, op.rarity!, stage)));
  // Each outfit by its full illustration, already resolved (quote- and slash-stripped names included).
  const skins = (skinsByModel.get(op.name) ?? []).flatMap((skin): [string, string, string?][] => {
    // A new outfit names its art in full, pinned to the skin-asset commit that added it
    // (the catalogue externalises it that way): that is published art too.
    const pinned = !!skin.image?.startsWith('https://raw.githubusercontent.com/arkpedia/arkpedia-skin-assets/');
    if (!skin.image || !(pinned || published(skin.image))) { console.warn(`[tier list catalogue] no illustration for the outfit "${op.name} - ${skin.name}"`); return []; }
    return [[tierId(`skin:${skin.skinId}`).slice(5), skin.name, ...lean(skin.image, artPath(op.name, op.rarity!, skin.name))]];
  });
  const skills = getSkillList(op).flatMap((skill, i): [number, string, string?][] => {
    const image = skill.icon || getSkillIconPath(op.name, skill.name);
    if (!skill.name || !image || !published(image)) { if (!op.portraitPending) console.warn(`[tier list catalogue] no skill icon for "${op.name} - ${skill.name}"`); return []; }
    return [[i + 1, skill.name, ...lean(image, skillPath(op.name, skill.name))]];
  });
  const baseSkills = (op.baseSkills ?? []).flatMap((skill): [string, string, string?][] => {
    const image = getBaseSkillIconPath(op.name, skill);
    const buff = (skill as { buffId?: string }).buffId;
    if (!buff || !image || !published(image)) { if (!op.portraitPending) console.warn(`[tier list catalogue] no base skill icon for "${op.name} - ${skill.name}"`); return []; }
    return [[tierId(`base:${id}:${buff}`).slice(6 + id.length), baseSkillDisplayName(skill), ...lean(image, baseSkillPath(op.name, baseSkillDisplayName(skill)))]];
  });
  return [{ id, name: op.name, rarity: op.rarity, icon, art, skins, skills, baseSkills }];
});
// Enemies, from the handbook index build-enemy-details.mjs wrote just before this script
// (generate:public runs it first): the ones the handbook shows, with an icon the index holds.
const enemyIndex = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/enemies-index.json'), 'utf8')) as { slug: string; name: string; icon?: string; hidden?: boolean }[];
const tierEnemies = enemyIndex.flatMap((enemy): [string, string, string?][] => {
  if (enemy.hidden || !enemy.icon || !published(enemy.icon)) return [];
  // The handbook's slug is the enemy page's address, the stablest name the index gives it.
  return [[tierId(enemyItemId(enemy.slug)).slice(6), enemy.name, ...lean(enemy.icon, enemyIconPath(enemy.name))]];
});
// Factions: every emblem in the image repository, by its file's name.
const tierFactions = publicFiles('faction-icons').filter((file) => file.endsWith('.webp')).map((file) => tierId(factionItemId(file.slice(0, -5))).slice(8)).sort((a, b) => a.localeCompare(b));
// Stories: the main story's chapters, the side stories and the vignettes, each with the art
// the Story page shows for it.
const tierStories = bundledStoryLibrary().flatMap((entry): [string, string, string?][] => {
  if (!['main', 'side', 'mini'].includes(entry.category) || !entry.image || !published(entry.image)) return [];
  return [[tierId(storyItemId(entry.id)).slice(6), entry.title, ...lean(entry.image, storyArtPath(entry.id))]];
});
// Archetypes (operator branches): every emblem in /branch-icons/.
const tierArchetypes = publicFiles('branch-icons').filter((file) => file.endsWith('.webp')).map((file) => tierId(archetypeItemId(file.slice(0, -5))).slice(7)).sort((a, b) => a.localeCompare(b));
// Story NPCs: every deduplicated named NPC portrait in /npc-icons/.
const tierNpcs = publicFiles('npc-icons').filter((file) => file.endsWith('.webp')).map((file) => tierId(npcItemId(file.slice(0, -5))).slice(4)).sort((a, b) => a.localeCompare(b));
// Gamemodes: high-level modes plus individual themes/seasons (IS1-IS6, RA1-RA2, CC Beta + CC#0-#12 + CCB#1-#5, TN1-TN6).
const GAMEMODE_ENTRIES: readonly [string, string, string][] = [
  ['integrated-strategies', 'Integrated Strategies', '/event-poster/Integrated Strategies Mission Event.webp'],
  ['reclamation-algorithm', 'Reclamation Algorithm', '/mode-marks/reclamation-algorithm.webp'],
  ['stationary-security-service', 'Stationary Security Service', '/mode-marks/stationary-security-service-art.webp'],
  ['contingency-contract', 'Contingency Contract', '/event-poster/Contingency Contract.webp'],
  ['trials-for-navigator', 'Trials for Navigator', '/event-poster/Trials for Navigator 1.webp'],
  ['stronghold-protocol', 'Stronghold Protocol', '/event-poster/Stronghold Protocol.webp'],
  ['holographic-combat-matrix', 'Holographic Combat Matrix', '/content-art/holographic-combat-matrix.webp'],
  ['vector-breakthrough', 'Vector Breakthrough', '/event-poster/Vector Breakthrough.webp'],
  ['annihilation', 'Annihilation', '/mode-marks/annihilation.webp'],
  ['paradox-simulation', 'Paradox Simulation', '/mode-marks/paradox-simulation.svg'],
  ['icebreaker-games', 'Icebreaker Games', '/event-poster/Rhodes Island Icebreaker Games.webp'],
  ['duel-channel', 'Duel Channel', '/event-poster/Duel Channel Green Grassville.webp'],
  ['poly-vision-museum', 'Poly Vision Museum', '/event-poster/Poly Vision Museum.webp'],
  ['rebuilding-mandate', 'Rebuilding Mandate', '/event-poster/Rebuilding Mandate.webp'],
  ['defense-protocols', 'Defense Protocols', '/content-art/defense-protocols.webp'],
  ['pinch-out', 'Pinch-Out', '/event-poster/Pinch-Out Experimental Operation.webp'],
  ['design-of-strife', 'Design of Strife', '/event-poster/Design of Strife.webp'],
  ['is1', "IS#1: Ceobe's Fungimist", '/content-art/rogue_0.webp'],
  ['is2', 'IS#2: Phantom & Crimson Solitaire', '/content-art/rogue_1.webp'],
  ['is3', 'IS#3: Mizuki & Caerula Arbor', '/content-art/rogue_2.webp'],
  ['is4', "IS#4: Expeditioner's Joklumarkar", '/content-art/rogue_3.webp'],
  ['is5', "IS#5: Sarkaz's Furnaceside Fables", '/content-art/rogue_4.webp'],
  ['is6', "IS#6: Sui's Garden of Grotesqueries", '/content-art/rogue_5.webp'],
  ['ra1', 'RA#1: Fire Within the Sand', '/content-art/sandbox_0.webp'],
  ['ra2', 'RA#2: Tales Within the Sand', '/content-art/sandbox_1.webp'],
  ['cc-beta', 'CC Beta', '/event-poster/Contingency Contract.webp'],
  ['cc0', 'CC#0: Operation Barrenland', '/event-poster/Contingency Contract Barrenland.webp'],
  ['cc1', 'CC#1: Operation Pyrite', '/event-poster/Contingency Contract Pyrite.webp'],
  ['cc2', 'CC#2: Operation Blade', '/event-poster/Contingency Contract Blade.webp'],
  ['cc3', 'CC#3: Operation Cinder', '/event-poster/Contingency Contract Cinder.webp'],
  ['cc4', 'CC#4: Operation Lead Seal', '/event-poster/Contingency Contract Lead Seal.webp'],
  ['cc5', 'CC#5: Operation Spectrum', '/event-poster/Contingency Contract Spectrum.webp'],
  ['cc6', 'CC#6: Operation Wild Scales', '/event-poster/Contingency Contract Wild Scales.webp'],
  ['cc7', 'CC#7: Operation Pine Soot', '/event-poster/Contingency Contract Pine Soot.webp'],
  ['cc8', 'CC#8: Operation Dawnseeker', '/event-poster/Contingency Contract Dawnseeker.webp'],
  ['cc9', 'CC#9: Operation Deepness', '/event-poster/Contingency Contract Deepness.webp'],
  ['cc10', 'CC#10: Operation Ashring', '/event-poster/Contingency Contract Ashring.webp'],
  ['cc11', 'CC#11: Operation Fake Waves', '/event-poster/Contingency Contract Fake Waves.webp'],
  ['cc12', 'CC#12: Operation Base Point', '/event-poster/Contingency Contract Base Point.webp'],
  ['ccb1', 'CCB#1: Operation Pyrolysis', '/event-poster/Contingency Contract Pyrolysis.webp'],
  ['ccb2', 'CCB#2: Operation Underdawn', '/event-poster/Contingency Contract Underdawn.webp'],
  ['ccb3', 'CCB#3: Operation Extinguished Sins', '/event-poster/Contingency Contract Extinguished Sins.webp'],
  ['ccb4', 'CCB#4: Operation Arclight', '/event-poster/Contingency Contract Arclight.webp'],
  ['ccb5', 'CCB#5: Operation Obliteration', '/event-poster/Contingency Contract Obliteration.webp'],
  ['tn1', 'Trials for Navigator #1', '/content-art/act1bossrush.webp'],
  ['tn2', 'Trials for Navigator #2', '/content-art/act2bossrush.webp'],
  ['tn3', 'Trials for Navigator #3', '/content-art/act3bossrush.webp'],
  ['tn4', 'Trials for Navigator #4', '/content-art/act4bossrush.webp'],
  ['tn5', 'Trials for Navigator #5', '/content-art/act5bossrush.webp'],
  ['tn6', 'Trials for Navigator #6', '/content-art/act6bossrush.webp'],
];
const tierGamemodes = GAMEMODE_ENTRIES.flatMap(([id, name, image]): [string, string, string][] => {
  if (!published(image)) { console.warn(`[tier list catalogue] missing gamemode art ${image} for "${name}"`); return []; }
  return [[tierId(gamemodeItemId(id)).slice(5), name, image]];
});
// Events: deduplicated non-rerun events from events_*.json with published poster art.
const eventSlug = (name: string) => eventTitle(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const seenEvents = new Set<string>();
const tierEvents = (loadAllEventYears() as { name?: string; poster?: string | null }[]).flatMap((entry): [string, string, string][] => {
  const rawName = entry.name?.trim();
  if (!rawName || isRerun(rawName) || !entry.poster) return [];
  const pinnedImage = entry.poster.startsWith('https://raw.githubusercontent.com/arkpedia/arkpedia-image-assets/');
  if (!(pinnedImage || published(entry.poster))) return [];
  const title = eventTitle(rawName);
  const slug = eventSlug(rawName);
  if (!slug || seenEvents.has(slug)) return [];
  seenEvents.add(slug);
  return [[tierId(eventItemId(slug)).slice(6), title, entry.poster]];
});

// Endfield tier list catalogue (data/endfield-tier-list.json + data/endfield-albums.json).
interface EndfieldTierData {
  operators?: { id: string; name: string; rarity: number; image: string; details?: unknown }[];
  bosses?: { id: string; name: string; image: string }[];
  patches?: { id: string; version: string; title: string; image: string }[];
  stories?: { id: string; name: string; image: string }[];
  characterStories?: { id: string; operatorId: string }[];
  gamemodes?: { id: string; name: string; image: string }[];
  maps?: { id: string; name: string; image: string }[];
}
const efDataPath = path.join(process.cwd(), 'data/endfield-tier-list.json');
const efData: EndfieldTierData = fs.existsSync(efDataPath) ? JSON.parse(fs.readFileSync(efDataPath, 'utf8')) : {};
const efPreviews: EndfieldPreviews = {};
const tierEfOperators = (efData.operators ?? []).flatMap((op): [string, string, number, string?][] => {
  if (!published(op.image)) { console.warn(`[tier list catalogue] missing Endfield operator art ${op.image}`); return []; }
  const id = tierId(efOperatorItemId(op.id));
  if (op.details != null) {
    if (!isEndfieldDetails(op.details)) throw new Error(`[tier list catalogue] Invalid Endfield details for ${op.id}`);
    efPreviews[id] = op.details;
  }
  return [[id.slice(6), op.name, op.rarity, ...lean(op.image, efOperatorIconPath(op.name))]];
});
fs.writeFileSync(path.join(process.cwd(), 'public', ENDFIELD_PREVIEWS), JSON.stringify(efPreviews));
const tierEfBosses = (efData.bosses ?? []).flatMap((boss): [string, string, string?][] => {
  if (!published(boss.image)) { console.warn(`[tier list catalogue] missing Endfield boss art ${boss.image}`); return []; }
  return [[tierId(efBossItemId(boss.id)).slice(8), boss.name, ...lean(boss.image, efBossIconPath(boss.name))]];
});
const efAlbumsPath = path.join(process.cwd(), 'data/endfield-albums.json');
const efAlbums: { albumName: string; coverFilename?: string; songs?: { songId: string; songName: string }[] }[] = fs.existsSync(efAlbumsPath) ? JSON.parse(fs.readFileSync(efAlbumsPath, 'utf8')) : [];
const tierEfMusic = efAlbums.flatMap((album) => {
  const cover = album.coverFilename;
  if (!cover || !published(`/album-covers/${cover}`)) return [];
  return (album.songs ?? []).flatMap((song): [string, string, string, string][] => {
    if (!song.songId || !song.songName) return [];
    return [[tierId(efMusicItemId(song.songId)).slice(9), song.songName, album.albumName, cover]];
  });
});
const tierEfPatches = (efData.patches ?? []).flatMap((patch): [string, string, string, string][] => {
  if (!published(patch.image)) { console.warn(`[tier list catalogue] missing Endfield patch art ${patch.image}`); return []; }
  return [[tierId(efPatchItemId(patch.id)).slice(9), patch.version, patch.title, patch.image]];
});
const tierEfStories = (efData.stories ?? []).flatMap((story): [string, string, string][] => {
  if (!published(story.image)) { console.warn(`[tier list catalogue] missing Endfield story art ${story.image}`); return []; }
  return [[tierId(efStoryItemId(story.id)).slice(9), story.name, story.image]];
});
const storyLinks = readRecord<{ operatorStories?: StoryLink[] }>('endfield-patches.json')?.operatorStories ?? [];
const tierEfCharStories = narrativeArtwork(efData, storyLinks, readCalendar(readRecord('endfield-events.json')), published)
  .map(({ id, operator, image, name }): [string, string, string, string] =>
    [tierId(efCharStoryItemId(id)).slice(10), operator, image, name]);
const tierEfGamemodes = (efData.gamemodes ?? []).flatMap((mode): [string, string, string?][] => {
  if (!published(mode.image)) { console.warn(`[tier list catalogue] missing Endfield gamemode art ${mode.image}`); return []; }
  return [[tierId(efGamemodeItemId(mode.id)).slice(8), mode.name, ...lean(mode.image, efGamemodeArtPath(mode.name))]];
});
const tierEfMaps = (efData.maps ?? []).flatMap((entry): [string, string, string?][] => {
  if (!published(entry.image)) { console.warn(`[tier list catalogue] missing Endfield map art ${entry.image}`); return []; }
  return [[tierId(efMapItemId(entry.id)).slice(7), entry.name, ...lean(entry.image, efMapArtPath(entry.name))]];
});

if (tierEnemies.length < 1000 || tierFactions.length < 30 || tierStories.length < 60) throw new Error(`[tier list catalogue] too few records to be right: ${tierEnemies.length} enemies, ${tierFactions.length} factions, ${tierStories.length} stories`);
fs.writeFileSync(path.join(process.cwd(), 'data/tier-list-catalogue.json'), JSON.stringify({
  operators: tierOperators,
  enemies: tierEnemies,
  factions: tierFactions,
  stories: tierStories,
  archetypes: tierArchetypes,
  npcs: tierNpcs,
  gamemodes: tierGamemodes,
  events: tierEvents,
  efOperators: tierEfOperators,
  efPreviews: true,
  efBosses: tierEfBosses,
  efMusic: tierEfMusic,
  efPatches: tierEfPatches,
  efStories: tierEfStories,
  efCharStories: tierEfCharStories,
  efGamemodes: tierEfGamemodes,
  efMaps: tierEfMaps,
} satisfies TierCatalogue) + '\n');
