import type { StoryLine, StoryPanelCue } from './nativeStory';
import { cueTime } from './storyCueTiming';

/** The prologue's battle and wait are one handoff. A browser has no
 * battle_start signal, so finish the authored lead-in before continuing
 * into the next readable section. Never navigate to a script target. */
export function storyClientHandoff(ending:StoryLine) {
  const command = (trigger:StoryPanelCue['trigger'], target:string) => ending.cues?.find(cue =>
    cue.kind === 'panel' && cue.group === 'trigger' && cue.trigger === trigger && cue.target === target);
  const battle = command('battle', 'guide_01');
  const wait = command('tutorial', 'battle_start');
  if (battle && wait) return {
    kind:'tutorial' as const, at:Math.max(cueTime(ending, battle), cueTime(ending, wait)),
  };
  const home = command('home', 'home');
  if (home) return { kind:'home' as const, at:cueTime(ending, home) };
}
