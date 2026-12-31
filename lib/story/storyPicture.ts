import { sceneFrames, type StoryLine, type StoryMotionCue, type StorySlot, type StoryTableauCue } from './nativeStory';
import { cueTime } from './storyCueTiming';

export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const unit = (n = 0) => clamp(n, 0, 1);
const isColor = (s?: string) => /^#[a-f\d]{6}$/i.test(s ?? '');
type Motion = StoryMotionCue & { start: number };
type Tone = Record<NonNullable<StoryMotionCue['effect']>, number>;

/** Map named AVG assets to the subset of screen treatments supported by
 * the browser. Unknown asset names never become CSS, URLs or class names. */
export function atmosphere(name = '') {
  if (/speedline|boost_|hyper|line_01|_trail|_attack|_sword|charge|explosion/.test(name)) return 'speed';
  if (/sea_bg|spray/.test(name)) return 'water';
  if (name === 'reddot') return 'dot';
  if (/signal|tvnoise|oldtv|picturetube|glitch|disturb|_code_|distorsion|projection/.test(name)) return 'signal';
  if (/rain|thundershower|bloodfalling/.test(name)) return 'rain';
  if (/snow|blizzard|avalanche/.test(name)) return 'snow';
  if (/smoke|smog|smock|steam|cloud|foodaroma/.test(name)) return 'smoke';
  if (/fire|burn|scorched/.test(name)) return 'embers';
  if (/sand|dust|wind|leavesfalling/.test(name)) return 'dust';
  if (/blackmask|dim_|blink_|confusion|oripathy|memoria|_eye_|blooddraw|roar|sound_wave/.test(name)) return 'vignette';
  if (/whitemask|light|glow|golden_|tyndall|sunshine|solarhalo|lantern|_dawn/.test(name)) return 'light';
}

export function impact(name = '') {
  if (/^emoji_/.test(name)) return 'accent';
  if (/vanish|mask|clouds_open|breathe|burststeam|shuihua|heal_|confusion|shield|anti_originiumarts/.test(name)) return 'ripple';
  if (/blade|slash|sword|daoguang|arrow|chixiao|wangbreak|hyper/.test(name)) return 'slash';
  if (/spark|fist|attack|atk_|hit|fire|boom|magic|hammer|light|ring|infect|sand|dust/.test(name)) return 'burst';
}

export function colorFilter(tone: Tone) {
  const { grayscale, colorinverse, chaos } = tone;
  if (!grayscale && !colorinverse && !chaos) return 'none';
  return 'grayscale(' + grayscale + ') invert(' + colorinverse + ') saturate(' + (1 + chaos) + ') hue-rotate(' + chaos * -32 + 'deg)';
}

/** The source uses landscape coordinates. Zoom just enough when the script
 * supplies translation only, otherwise the movement is clamped to zero. */
export function camera(x = 0, y = 0, zoom = 1) {
  const dx = x / 19.2, dy = -y / 10.8;
  const scale = clamp(Math.max(zoom, 1 + Math.max(Math.abs(dx), Math.abs(dy)) / 48), 1, 1.45);
  const edge = (scale - 1) * 48;
  return 'translate(' + clamp(dx, -edge, edge) + '%, ' + clamp(dy, -edge, edge) + '%) scale(' + scale + ')';
}

/** Derive the finished composition independently of how the reader got to
 * this line. One-shot effects are separate and only play on forward turns. */
export function storyPictures(lines: StoryLine[]) {
  let background: string | undefined, pan: Motion | undefined;
  let veil = { color:'#000000', opacity:0 };
  const tone: Tone = { grayscale:0, colorinverse:0, chaos:0 };
  const focus = { char:0, bg:0, cg:0, lbg:0, cgitem:0 };
  const ambient = new Map<number, Motion>();
  const curtains = new Map<number, Motion>();
  const opacity = { l:1, m:1, r:1 };
  const portraits: Partial<Record<StorySlot, string>> = {};
  return sceneFrames(lines).map((frame, index) => {
    const line = lines[index];
    if (frame.bg !== background) { background = frame.bg; pan = undefined; }
    const actors: Partial<Record<StorySlot, Motion>> = {};
    for (const slot of ['l','m','r'] as const) {
      if (frame[slot] !== portraits[slot]) opacity[slot] = 1;
      portraits[slot] = frame[slot];
    }
    const tableaux: { cue: StoryTableauCue; start: number; end: number }[] = [];
    const started: Motion[] = [];
    const startTone = { ...tone };
    const startVeil = veil;
    const hits: { type: string; cue: Motion }[] = [];
    const shakes: Motion[] = [];
    let filter: Motion | undefined, fade: Motion | undefined;
    let focusTime = 0, curtainTime = 0;
    for (const raw of line.cues ?? []) {
      // The final frame still owns this row. Only the intervening cast
      // uses the same compressed clock as sound and camera cues.
      if (raw.kind === 'tableau') {
        if (tableaux.length < 4 && (raw.l || raw.m || raw.r) && raw.duration > 0) {
          const start = cueTime(line, raw);
          const end = cueTime(line, { ...raw, at:raw.at + raw.duration });
          if (end > start && end <= 6) tableaux.push({ cue:raw, start, end });
        }
        continue;
      }
      if (!['ambient','impact','focus','curtain','actor','pan','filter','fade','shake'].includes(raw.kind)) continue;
      const cue: Motion = { ...raw, start:cueTime(line, raw) } as Motion;
      switch (cue.kind) {
        case 'pan':
          pan = { ...cue, xFrom:cue.xFrom ?? pan?.x, yFrom:cue.yFrom ?? pan?.y,
            zoomFrom:cue.zoomFrom ?? pan?.zoom, zoom:cue.zoom ?? pan?.zoom };
          break;
        case 'actor': {
          const slot = cue.slot ?? frame.focus ?? 'm';
          actors[slot] = cue;
          if (frame[slot] && cue.opacity != null && cue.opacity > 0) opacity[slot] = unit(cue.opacity);
          break;
        }
        case 'shake':
          if (cue.duration !== 0 && shakes.length < 4) shakes.push(cue);
          break;
        case 'impact': {
          const type = impact(cue.motif);
          if (type) hits.push({ type, cue });
          break;
        }
        case 'ambient':
          if (cue.motif) {
            started.push(cue);
            ambient.set(cue.layer ?? 1, cue);
          }
          else if (cue.layer != null) ambient.delete(cue.layer);
          else ambient.clear();
          break;
        case 'curtain':
          if (cue.direction == null) curtains.clear();
          else if (!cue.amount) curtains.delete(cue.direction);
          else curtains.set(cue.direction, cue);
          curtainTime = cue.duration ?? .6;
          break;
        case 'focus':
          if (cue.target) focus[cue.target] = unit(cue.amount);
          focusTime = cue.duration ?? .6;
          break;
        case 'filter':
          if (!cue.effect) break;
          if (filter?.effect === cue.effect) startTone[cue.effect] = tone[cue.effect];
          else if (cue.amountFrom != null) startTone[cue.effect] = unit(cue.amountFrom);
          tone[cue.effect] = unit(cue.amount);
          filter = cue;
          break;
        case 'fade': {
          const color = isColor(cue.color) ? cue.color! : veil.color;
          veil = { color, opacity:unit(cue.opacity) };
          // Collapse repeated blockers to one wash, avoiding strobing. The
          // last target still persists even when a turn is skipped.
          if (!fade || veil.opacity >= (fade.opacity ?? 0)) fade = cue;
          break;
        }
      }
    }
    // A start and clear between two spoken lines is an interstitial, not
    // a new persistent layer. Limit overlapping bursts on rapid sequences.
    const passing = started.filter(cue => ambient.get(cue.layer ?? 1) !== cue)
      .map(cue => ({ type:atmosphere(cue.motif), cue })).filter(item => item.type).slice(0, 2);
    const bursts = hits.length <= 6 ? hits : Array.from({ length:6 }, (_, n) => hits[Math.round(n * (hits.length - 1) / 5)]);
    const isCg = frame.bg?.startsWith('images/');
    return {
      frame, pan, actors, tableaux, opacity:{ ...opacity }, shakes, hits:bursts, passing, fade, startVeil, veil, filter,
      from:colorFilter(startTone), to:colorFilter(tone),
      focusTime, soft: isCg ? Math.max(focus.cg, focus.cgitem) : Math.max(focus.bg, focus.lbg),
      portraitSoft:focus.char, curtainTime, curtains:[...curtains.values()],
      ambient:[...ambient].map(([layer, cue]) => ({ layer, type:atmosphere(cue.motif), cue }))
        .filter(item => item.type).slice(-3),
    };
  });
}
