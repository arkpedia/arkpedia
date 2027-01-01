import type { StoryAudioCue, StoryCue, StoryMotionCue } from './nativeStory';
import type { VisualCues } from './storyRowKey';

// Only the cd758bf reader predates these EN cue corrections. Locations
// and audio positions are zero-based, including silent commands before a turn.
// The three additional sound IDs already occur in both this reader and its
// digest-checked sound index. No script-provided audio enters the visual chunks.
type Correction = [row:string, ordinal:number, original:StoryAudioCue | null, restored:StoryAudioCue];
const corrections:Correction[] = [
  ['act9d0/3:228', 1, {kind:'music',key:'m_sys_lab_loop',intro:'m_sys_lab_intro',loop:true,volume:0.4}, {kind:'music',key:'m_sys_lab_loop',intro:'m_sys_lab_intro',loop:true,volume:0.4,crossTime:5}],
  ['act12mini/5:210', 2, {kind:'sound',key:'d_avg_lightrain_loop',channel:'bgs',loop:true,volume:1,fade:6}, {kind:'sound',key:'d_avg_lightrain_loop',channel:'bgs',loop:true,volume:1,fade:6,crossTime:2}],
  ['act24side/8:43', 0, {kind:'sound',key:'d_avg_lightrain_loop',channel:'bgs',loop:true,volume:1,fade:6,at:3}, {kind:'sound',key:'d_avg_lightrain_loop',channel:'bgs',loop:true,volume:1,fade:6,crossTime:2,at:3}],
  ['act13d0/0:169', 0, null, {kind:'stopMusic',fade:2}],
  ['act16d5/4:79', 0, {kind:'music',key:'m_bat_corrosion_loop',intro:'m_bat_corrosion_intro',loop:true,volume:0.4}, {kind:'music',key:'m_bat_corrosion_loop',intro:'m_bat_corrosion_intro',loop:true,volume:0.4,at:0.7}],
  ['act16d5/4:79', 1, {kind:'sound',key:'d_avg_bigbell',volume:1,at:5.4}, {kind:'sound',key:'d_avg_bigbell',volume:1,at:6.1}],
  ['act16d5/6:0', 3, {kind:'sound',key:'d_gen_walk_n',volume:0.5,at:2}, {kind:'sound',key:'d_gen_walk_n',volume:0.5,delay:0.5,at:2}],
  ['act16d5/10:18', 0, null, {kind:'musicVolume',volume:0.4,fade:1,at:0.6}],
  ['act17side/21:144', 1, {kind:'stopMusic',fade:3}, {kind:'stopMusic',fade:3,at:2}],
  ['act17side/21:144', 2, {kind:'music',key:'m_avg_nervous_loop',intro:'m_avg_nervous_intro',loop:true,volume:0.8,fade:1,delay:0.5}, {kind:'music',key:'m_avg_nervous_loop',intro:'m_avg_nervous_intro',loop:true,volume:0.8,fade:1,delay:0.5,at:2}],
  ['act17side/21:144', 3, {kind:'sound',key:'d_avg_sea',channel:'sea',loop:true,volume:0.6}, {kind:'sound',key:'d_avg_sea',channel:'sea',loop:true,volume:0.6,at:2}],
  // The repeated Seaborn entrance supplies the omitted two-second wait.
  ['act17side/23:96', 6, {kind:'sound',key:'d_gen_walk_n',at:1}, {kind:'sound',key:'d_gen_walk_n',at:3}],
  ['act17side/23:267', 3, {kind:'sound',key:'d_gen_explo_n'}, {kind:'sound',key:'d_gen_explo_n',at:0.51}],
  ['act17side/23:267', 4, {kind:'sound',key:'d_sp_ballista'}, {kind:'sound',key:'d_sp_ballista',at:0.51}],
  ['act17side/23:267', 5, {kind:'sound',key:'d_avg_rockfall',volume:1}, {kind:'sound',key:'d_avg_rockfall',volume:1,at:0.51}],
  ['act17side/23:289', 3, {kind:'sound',key:'d_gen_explo_n',at:0.51}, {kind:'sound',key:'d_gen_explo_n',at:1.02}],
  ['act17side/23:289', 4, {kind:'sound',key:'d_sp_ballista',at:0.51}, {kind:'sound',key:'d_sp_ballista',at:1.02}],
  ['act17side/23:289', 5, {kind:'sound',key:'d_avg_rockfall',volume:1,at:0.51}, {kind:'sound',key:'d_avg_rockfall',volume:1,at:1.02}],
  ['act18d3/16:23', 0, {kind:'stopMusic',at:2}, {kind:'stopMusic',fade:2,at:2}],
  ['act18side/10:0', 2, null, {kind:'sound',key:'d_avg_cloakmovement',volume:0.7,at:3}],
  ['act18side/15:10', 0, null, {kind:'sound',key:'d_avg_clothmovement',volume:1,at:0.51}],
  ['act21side/3:228', 0, {kind:'stopMusic'}, {kind:'stopMusic',fade:2}],
  ['act25side/3:196', 1, {kind:'stopSound',channel:'a',fade:1,at:1.5}, {kind:'stopSound',channel:'a',fade:1,block:true,at:1.5}],
  ['act25side/12:181', 0, {kind:'stopMusic'}, {kind:'stopMusic',fade:1}],
  ['act25side/23:15', 0, {kind:'sound',key:'d_avg_bodyfalldown2'}, {kind:'sound',key:'d_avg_bodyfalldown2',volume:0.7}],
  // Both silent loops have a two-second fade with no target. These levels
  // are inferred from the same clips in act38side_05_beg and act40side_06_end.
  ['act38side/16:35', 2, null, {kind:'soundVolume',channel:'bgs',volume:0.7,fade:2,at:1}],
  ['act40side/2:58', 2, null, {kind:'soundVolume',channel:'a',volume:0.5,fade:2,at:1}],
  ['act40side/9:9', 3, {kind:'sound',key:'d_avg_sundries',channel:'2',at:0.5}, {kind:'sound',key:'d_avg_sundries',channel:'2',volume:0.5,at:0.5}],
  ['main_0/0:98', 0, {kind:'music',key:'m_dia_escape_loop',intro:'m_dia_escape_intro',loop:true,volume:0.8,fade:1.5,delay:0.5}, {kind:'music',key:'m_dia_escape_loop',intro:'m_dia_escape_intro',loop:true,volume:0.8,fade:1.5,delay:0.5,at:0.5}],
  ['main_0/0:98', 1, {kind:'sound',key:'b_char_rockexplo'}, {kind:'sound',key:'b_char_rockexplo',at:0.5}],
  ['main_14/24:184', 0, {kind:'music',key:'m_avg_dignified_loop',intro:'m_avg_dignified_intro',loop:true}, {kind:'music',key:'m_avg_dignified_loop',intro:'m_avg_dignified_intro',loop:true,volume:0.6}],
  ['main_17/11:112', 1, {kind:'stopSound',channel:'cry',at:3.5}, {kind:'stopSound',channel:'cry',fade:2.5,at:3.5}],
  // The earlier runsand used bgs. Infer that channel for the single shot
  // immediately before its otherwise orphaned bgs ramp, without looping it.
  ['story_asbest_set_1/0:68', 0, {kind:'sound',key:'d_gen_runsand'}, {kind:'sound',key:'d_gen_runsand',channel:'bgs'}],
  ['story_blkkgt_set_1/0:248', 0, {kind:'sound',key:'d_gen_smallearthquake'}, {kind:'sound',key:'d_gen_smallearthquake',volume:0.8}],
  ['story_plosis_set_1/0:60', 3, {kind:'sound',key:'d_avg_radio'}, {kind:'sound',key:'d_avg_radio',at:1}],
  ['story_robin_set_1/0:55', 3, {kind:'sound',key:'d_gen_doorclosequite',at:6}, {kind:'sound',key:'d_gen_doorclosequite',at:9}],
  ['story_robin_set_1/0:55', 4, {kind:'music',key:'m_avg_calm_loop',loop:true,volume:0.6,at:6}, {kind:'music',key:'m_avg_calm_loop',loop:true,volume:0.6,at:11}],
  ['story_whispr_set_1/0:0', 2, null, {kind:'sound',key:'d_gen_doorknockquite',at:2}],
  ['story_yuki_set_1/0:71', 0, {kind:'sound',key:'d_gen_fightgeneral',at:1}, {kind:'sound',key:'d_gen_fightgeneral',at:1.6}],
  ['story_yuki_set_1/0:71', 1, {kind:'sound',key:'d_gen_fightgeneral',at:1}, {kind:'sound',key:'d_gen_fightgeneral',at:1.6}],
  ['story_yuki_set_1/0:71', 2, {kind:'sound',key:'d_gen_fightgeneral',at:1.55}, {kind:'sound',key:'d_gen_fightgeneral',at:2.15}],
];

const byRow = new Map<string, Correction[]>();
for (const item of corrections) byRow.set(item[0], [...byRow.get(item[0]) ?? [], item]);

export function isStoryAudio(cue:StoryCue):cue is StoryAudioCue {
  return cue.kind === 'sound' || cue.kind === 'stopSound' || cue.kind === 'soundVolume' ||
    cue.kind === 'music' || cue.kind === 'stopMusic' || cue.kind === 'musicVolume';
}

// Use exactly the same numeric lookup table for packing and restoring.
// The public reader checks the original row key before applying this table.
export function pinnedStoryCues(row:string, source:StoryCue[] = []) {
  const edits = byRow.get(row);
  if (!edits) return source;
  const pool = source.slice();
  for (const [, ordinal, original, restored] of edits) {
    const indices = pool.flatMap((cue, i) => isStoryAudio(cue) ? [i] : []);
    const index = indices[ordinal] ?? pool.length;
    if (ordinal > indices.length || original && JSON.stringify(pool[index]) !== JSON.stringify(original)) {
      throw Error('Unexpected original audio in ' + row);
    }
    pool.splice(index, original ? 1 : 0, restored);
  }
  return pool;
}

/** A new, removed, reordered or changed audio instruction needs review. */
export function verifyStoryAudio(row:string, source:StoryCue[], projected:StoryCue[] = []) {
  if (JSON.stringify(source.filter(isStoryAudio)) !== JSON.stringify(projected.filter(isStoryAudio))) {
    throw Error('Unexpected audio change in ' + row);
  }
}

export function restoreStoryCues(row:string, source:StoryCue[] | undefined, changes:VisualCues) {
  const original = pinnedStoryCues(row, source);
  const reference = (index:number) => {
    if (!Number.isInteger(index) || !original[index]) throw Error('Invalid cue reference in ' + row);
    return original[index];
  };
  const restored = changes.map(change => {
    // Two identical cues may reuse one index at different positions on
    // the timeline. Preserve distinct object identities for cueTime.
    if (typeof change === 'number') return { ...reference(change) };
    if (Array.isArray(change)) {
      const base = reference(change[0]);
      if (isStoryAudio(base) || 'kind' in change[1]) throw Error('Invalid visual patch in ' + row);
      return { ...base as StoryMotionCue, ...change[1] };
    }
    if (isStoryAudio(change)) throw Error('Inline audio in ' + row);
    return change;
  });
  verifyStoryAudio(row, original, restored);
  return restored;
}
