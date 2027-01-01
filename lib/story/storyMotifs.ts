import particleDurations from './storyParticleTiming.json';
import particlePhases from './storyParticlePhases.json';
type Timing = { duration:number; loop:boolean; delay?:number; lifetime?:number };
const timings:Record<string,Timing> = particleDurations;

/** Controller summaries use seconds. Visual ranges describe one dominant
 * source channel. They are bounds for a browser treatment, not keyframes. */
export interface EffectPhase {
  entry?:number;
  cycle?:number;
  release?:number;
  hold?:boolean;
  alpha?:number[]; // first, peak, last, seconds to peak
  scale?:number[];
  turn?:number;
  travel?:number[]; // from x,y to x,y in a Y-up effect plane
  tint?:number[];
}
const phases:Record<string,EffectPhase> = particlePhases;
type Kind = 'ambient' | 'impact';

function measured<T>(table:Record<string,T>, kind:Kind, name:string):T | undefined {
  const key = kind + '/' + name;
  if (Object.hasOwn(table,key)) return table[key];
  if (Object.hasOwn(table,name)) return table[name];
}

export function particlePhase(kind:Kind, name:string) { return measured(phases,kind,name); }

/** Duration includes the start delay, the visible emitter lifetime and
 * default animation. A conditional exit has its own script clock. */
export function particleTiming(kind:Kind, name:string):Timing {
  const timing = measured(timings,kind,name);
  if (timing && timing.duration > 0) return timing;
  return { duration:kind === 'impact' ? .52 : .98, loop:kind === 'ambient' && name !== 'sheepshow', delay:0 };
}

export function sustainedAtmosphere(name:string) {
  return particleTiming('ambient',name).loop || !!particlePhase('ambient',name)?.hold;
}

/** Source materials can animate independently of their emitters. Give a
 * dominant material a bounded influence on the field. Its disappearance
 * must not cut off the separate particle tail. */
export function fieldStrength(phase:EffectPhase, elapsed:number) {
  const { alpha, cycle, entry } = phase;
  const duration = cycle || entry;
  if (!alpha || !duration || alpha[1] <= 0) return 1;
  const [first,peak,last,at] = alpha;
  const t = cycle ? elapsed % cycle : Math.min(duration,elapsed);
  const value = t < at ? first + (peak-first)*t/at
    : peak + (last-peak)*Math.max(0,t-at)/(duration-at || 1);
  return .6 + .4*Math.max(0,Math.min(1,value/peak));
}

/** AVG names in the pinned EN story_variables.json and story scripts.
 * A family selects a browser treatment, not a reconstruction of its prefab.
 * The command audit reports any future name absent from this inventory. */
function inventory<T extends string>(families:Record<T,string>) {
  const motifs = new Map<string,T>();
  for (const kind of Object.keys(families) as T[]) {
    for (const name of families[kind].trim().split(/\s+/)) motifs.set(name, kind);
  }
  return (name = '') => motifs.get(name);
}

export const atmosphere = inventory({
  speed:`070cg_swordblooming 070cg_swordcharge cross_star_explosion eblana_attack
    hoshiguma_boost_down hoshiguma_boost_up hyper line_01 nasacharge nearl_trail speedline
    064cg_slash hoshiguma_slashscreen`,
  water:'sea_bg spray',
  dot:'reddot',
  // Alert and camera accompany the television and projected interview.
  // Mantra communication and the false memory transition distort the signal.
  signal:`062cg_tvnoise 073_code_01 distorsion glitch oldtv picturetube projection_birth
    projection_die projection_time screen_disturb_01 screen_disturb_02 signalinterference
    tvnoise screendistortion 064cg_alart camara_01 transition 066cg_mantrasoundonly`,
  rain:'068cg_rain blood_rain bloodfalling rain rain_fp raingrey thundershower',
  snow:'072cg_snowcoverwindow avalanche blizzard lightsnow snow snowpowder',
  frost:'icecage',
  // The Phantom layers resolve to AVG_062_smoke_01/02. Wolf manifestations
  // accompany phantom magic and Dolly's entrance a sudden puff.
  smoke:`073_smoke_01 blacksmoke_01 blacksmoke_02 cnclouds darkcloud_thunder
    foodaroma_01 foodaroma_02 hotsteam smock smog smoke smoke_01 smoke_l smoke_ptc smokebomb
    steam_kal steam_m3 steam_sw steamrelease 062cg_phantom_front 062cg_phantom_bihand
    wlfmster_01 wlfmster_02 wlfmster_03 wlfmster_04 sheepshow`,
  embers:`blackfire blackfire_around blackfire_swirl blood_fire_01 burn deathburning firefly
    firefly_01 firework_senkou fireworks purple_fire scorchedearth yellow_fire`,
  // originiumrain is AVG_060_dust_01, not a weather cue.
  dust:'068cg_dust dust_01 leavesfalling sand sand02 wind windburst originiumrain 068cg_dissolve craddle',
  petals:'068cg_flower',
  birds:'068cg_birds',
  vignette:`073_blink_01 073_blink_02 blackmask blooddraw confusion_centra confusion_loop dim_closeeye
    dim_openeye memoria oripathy roar sound_wave_01 sound_wave_02 wlfmster_eye_01 wlfmster_eye_02
    tlxy_laugh 066cg_mantracloseup`,
  stage:'stage_01 stage_02',
  // The guardian meets the sunrise, the chapel and birth scenes carry a
  // halo, and Nearl and the Originium chamber are described as blinding.
  light:`072cg_dawn 072cg_solarhalo 073_light_01 glow_01 glow_42i11_01 glow_42i11_02 glow_l glow_s
    golden_melody_01 golden_melody_02 golden_ray golden_star_01 lantern light light_of_origin_stone
    slbell_glow soul_glow spotlight spotlight_02 street_white_light sunlight_01 sunlight_l sunlight_r
    sunshine_upperedge tyndall whitemask gateopen ancestor church_01 church_02 birth_01 nearl_showup
    070cg_originium originiumcast_mantra 066cg_mantraopen`,
});

export const impact = inventory({
  accent:`emoji_blackline emoji_dizzy emoji_kira emoji_matter emoji_musicalnote emoji_proud
    emoji_question emoji_shy emoji_sweat emoji_sweat02`,
  // Muelsyse's show/hide are explicitly water. The hidden realm opens
  // with a sphere, the wire action is AVG_V071_line_01.
  ripple:`anti_originiumarts blackmask breathe_01 clouds_open confusion_connect hoshiguma_burststeam
    magic_shield_01 magic_shield_02 oripathy_heal_01 oripathy_heal_02 shuihua vanish whitemask
    muesys_hide muesys_show huanjing`,
  slash:`071cg_arrow 071cg_hyper 073_slash_01 bladeline_01_large bladeline_01_small bladeline_red
    chixiao_01 chixiao_slash01 daoguang_blue goldenslash_hit hoshiguma_slash slash_01_l slash_01_s
    slash_02_l slash_02_s slash_cross slash_cross_hit slash_fold slash_fold_hit slash_hit_01
    slash_hit_02 thornsblade_large wangbreak xiangchong`,
  lattice:'route',
  burst:`amiya_atk_01 boom_01 demoninfect dust_step fist_01 fist_02 fist_hit_01 fist_hit_02
    hammer_01_l hammer_01_s hammer_02_s lance_hit_01 lighting magic_fire_01 magic_hit_01 magic_hit_02
    magic_ice_01 magic_lightning_01 redring ringburst ringstart sand sand_transition sandfall_01
    sandtornado spark_01 spark_01_large spark_01_mid spark_02_large spark_02_mid`,
});
