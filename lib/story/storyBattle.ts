import pin from '../../config/story-battle.json';
import { catalogueReader, STORY_REVISION } from './storyRelease';
import type { Section } from './storyChapters';
import { canonicalStoryPart } from './storyAliases';

export type BattleStage = {
  chapter:string;
  id:string;
  code:string;
  title:string;
  /** Existing article that hosts the trigger, never an episode address. */
  anchor:number;
};

const stages = new Map<string, BattleStage[]>();
if (catalogueReader && pin.package === STORY_REVISION) {
  for (const [chapter, rows] of Object.entries(pin.index)) {
    stages.set(chapter, rows.map(fields => {
      const [id, code, title, anchor] = fields as [string, string, string, number];
      return { chapter, id, code, title, anchor:canonicalStoryPart(chapter, anchor) };
    }));
  }
}

export function battleStages(chapter:string):readonly BattleStage[] {
  return stages.get(chapter) ?? [];
}

/** Put a stage's own dialogue between before/after episodes. A different
 * training stage that follows it belongs after both halves of that pair. */
export function chapterBattles(chapter:string, sections:readonly Section[]) {
  const grouped = new Map<number, BattleStage[]>();
  for (const stage of battleStages(chapter)) {
    const at = sections.findIndex(part => part[0] === stage.anchor);
    if (at < 0) continue;
    const [, code, , tag] = sections[at];
    const following = sections[at + 1];
    const through = code !== stage.code && tag === 'before' && following?.[1] === code && following[3] === 'after';
    const index = through ? following[0] : stage.anchor;
    if (!grouped.has(index)) grouped.set(index, []);
    grouped.get(index)!.push(stage);
  }
  return grouped;
}
