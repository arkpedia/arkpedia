import { sceneImage, type StoryPanelCue } from './nativeStory';

const artwork = 'c3e445e67f358120b445f98e9f59cc3ca65d0a5d';

// TA-11 puts a fracture effect over black. There is no complete still for
// this effect, and the next CG must stay hidden until the display clears.
export function storyFracture(revision:string | undefined, panel:Pick<StoryPanelCue,'animeKv' | 'entryIndex' | 'entryFrom' | 'entryTo'>) {
  const { animeKv, entryFrom, entryTo } = panel;
  return revision === artwork && !panel.entryIndex && animeKv === 'act49side_02' &&
    (entryFrom === 0 && (entryTo === .3 || entryTo === 1) || entryFrom === .3 && entryTo === 1);
}

const consoleArt = 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/'
  + artwork + '/assets/dyn/avg/animatedkv/act4mainss_01/';

// Entry lengths in the public EN descriptors at assets.eltik.net/myrtle/en/
// spine/avg/animatedkv/<key>/<key>[ui].json. Only timing metadata is used.
// Fractions address one selected clip. TR-28's second entry is a later reveal.
export const entrySeconds:Record<NonNullable<StoryPanelCue['animeKv']>, readonly number[]> = {
  act3mainss_01:[20.166666], act3mainss_02:[46], act47side_01:[8.016666], act4mainss_01:[8.583333, 2],
  act49side_01:[50.616665], act49side_02:[1.75],
};

/** Pan and zoom interpolate together in the illustration's 1280 × 720
 * reference frame. One surface covering both endpoints also covers every
 * intermediate frame, without changing the camera's speed or destination. */
export function storyKeyArtCover(panel:StoryPanelCue) {
  if (!panel.animeKv || !(panel.moveTime || panel.zoomTime)) return;
  const { xFrom = 0, yFrom = 0, zoomFrom = 1, xTo = panel.x ?? 0, yTo = panel.y ?? 0, zoom = zoomFrom } = panel;
  if (zoomFrom <= 0 || zoom <= 0 || (xFrom === xTo && yFrom === yTo && zoomFrom === zoom)) return;
  const fit = (x:number, y:number, scale:number) =>
    (1 + 2 * Math.max(Math.abs(x) / 1280, Math.abs(y) / 720)) / scale;
  return Math.max(1, fit(xFrom, yFrom, zoomFrom), fit(xTo, yTo, zoom));
}

/** Elapsed time is measured from the reader turn, including authored delays.
 * A seek or reduced-motion render omits it and samples the endpoint directly.
 * Script duration controls the scrub. Source seconds address the clip. */
export function sampleStoryKeyArt(panel: Pick<StoryPanelCue,'animeKv'|'entryIndex'|'entryFrom'|'entryTo'|'duration'> &
  { start:number; entryTime?:number }, elapsed?:number) {
  const duration = Math.max(0, panel.entryTime ?? panel.duration ?? 0);
  const progress = elapsed == null ? 1 : elapsed < panel.start ? 0
    : duration ? Math.min(1, (elapsed - panel.start) / duration) : 1;
  const from = panel.entryFrom ?? 0;
  const to = panel.entryTo ?? 1;
  const entry = Math.min(1, Math.max(0, progress === 1 ? to : from + (to - from) * progress));
  const length = panel.animeKv && entrySeconds[panel.animeKv]?.[panel.entryIndex ?? 0];
  return { progress, entry, seconds:length == null ? undefined : entry * length };
}

/** Pair the exact entry interval with the complete CG from its scene.
 * The animatedkv trees also contain transparent fragments, backgrounds
 * missing actors and images from later scenes. Never infer a frame URL
 * from the timeline name or expose a later reveal on a seek. */
export function storyKeyArt(revision:string | undefined, panel:Pick<StoryPanelCue,'animeKv' | 'entryIndex' | 'entryFrom' | 'entryTo'>) {
  if (revision !== artwork || panel.entryIndex) return;
  const { animeKv, entryFrom, entryTo } = panel;
  if (animeKv === 'act3mainss_01') {
    if (entryFrom === 0 && entryTo === .2) return sceneImage(artwork, 'images/66_i27.png');
    if (entryFrom === .6 && entryTo === .8) return sceneImage(artwork, 'images/66_i28.png');
  }
  if (animeKv === 'act3mainss_02') {
    if (entryFrom === 0 && entryTo === .2) return sceneImage(artwork, 'images/66_i26.png');
    if (entryFrom === .2 && entryTo === .5) return sceneImage(artwork, 'images/66_i25.png');
  }
  if (animeKv === 'act49side_01' && entryFrom === 0 && entryTo === .3) return sceneImage(artwork, 'images/70_i16_1.png');
  // act47side 08 end, 312–314: the unanimated CG is faded out to make
  // room for the same boat scene. Keep it until the display is cleared.
  if (animeKv === 'act47side_01' && entryFrom === 0 && entryTo === 1) return sceneImage(artwork, 'images/68_i10.png');
  if (animeKv !== 'act4mainss_01') return;
  // TR-28, 240–291: keep the script's blue console before the error.
  // The next character only enters in Image 73_i03_4, after the clear.
  if (entryFrom === .3 && entryTo === .6) return consoleArt + 'kv_01.png';
  if (entryFrom === .6 && entryTo === .8) return sceneImage(artwork, 'images/73_i03_2.png');
  if (entryFrom === .8 && entryTo === 1) return consoleArt + 'kv_02.png';
}
