import type { NativeStorySection, StoryLine } from './nativeStory';
import { cueTime } from './storyCueTiming';
import { storyFilms, storyMotion, type StoryFilm } from './storyMotion';

export { storyFilms, type StoryFilm };
export interface StoryFilmCue { film:StoryFilm; at:number }

export function storyFilmCue(line:StoryLine): StoryFilmCue | undefined {
  for (const cue of line.cues ?? []) {
    if (cue.kind !== 'panel' || cue.trigger !== 'video' || !cue.target || !Object.hasOwn(storyFilms, cue.target)) continue;
    return { film:cue.target as StoryFilm, at:cueTime(line, cue) };
  }
}

// The 14-22 opening is a video-only script. It has a two-second delay
// after the previous part's outro and no dialogue index of its own.
export function storyFilmOpening(section:NativeStorySection, next?:NativeStorySection) {
  return section.path === 'obt/main/level_main_14-19_end' && next?.path === 'obt/main/level_main_14-20_end'
    ? { film:'02' as const, at:2 } : undefined;
}

// A catalogue slot without a dialogue file. Its address stays distinct
// from the two scripts on either side, including the missing battle slot.
export const filmPart = { chapter:'main_14', index:39, film:'02', code:'14-22' } as const;
export function filmSuccessor<T extends NativeStorySection>(chapter:string, sections:T[]) {
  if (chapter !== filmPart.chapter) return;
  const position = sections.findIndex(section => section.index === 38);
  if (position < 0) return;
  const next = sections[position + 1];
  if (next?.index === 41 && next.code === filmPart.code && next.tag === 'after' &&
    storyFilmOpening(sections[position], next)?.film === filmPart.film && storyFilmSource(filmPart.film)) return next;
}

export function privateStoryFilms() {
  return process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_STORY_MEDIA === '1' &&
    typeof window !== 'undefined' && /^(?:127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
}

export function storyFilmSource(film:StoryFilm) {
  if (!Object.hasOwn(storyFilms, film)) return;
  if (process.env.NODE_ENV === 'development' && privateStoryFilms()) return '/__local-story/videos/' + storyFilms[film];
  return storyMotion?.film(film);
}
