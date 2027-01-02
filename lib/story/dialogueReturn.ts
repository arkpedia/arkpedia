import type { DialogueResult } from './dialogueSearch';
import { initialRelatedLanguage } from './relatedLanguage';
import { readDoctorName } from './storyDoctorStorage';
import type { StoryLanguage } from './storyLanguages';
import { STORY_REPLIES_KEY } from './storyReplies';
import { currentVisit } from './storyTrail';

export interface DialogueReturn {
  scope: string;
  language: StoryLanguage;
  category: string;
  chapter: string;
  query: string;
  scanned: Map<string, DialogueResult>;
  shown: number;
  focused: string;
  scroll: number;
}

// Keep only the most recent journey, in memory for this tab. History never
// receives the query, a passage, the Doctor name or branch choices.
let previous: {
  visit: object;
  doctor: string;
  replies: string | null;
  search: DialogueReturn;
} | undefined;

export function rememberDialogue(search: DialogueReturn) {
  const visit = currentVisit();
  previous = undefined;
  if (!visit) return;
  try {
    previous = { visit, doctor: readDoctorName(), replies: localStorage.getItem(STORY_REPLIES_KEY), search };
  } catch { /* No safe way to check the selected branches on return. */ }
}

export function takeDialogueReturn() {
  const saved = previous;
  if (!saved || saved.visit !== currentVisit()) return;
  previous = undefined;
  try {
    if (saved.search.language === initialRelatedLanguage() && saved.doctor === readDoctorName() &&
        saved.replies === localStorage.getItem(STORY_REPLIES_KEY)) return saved.search;
  } catch { /* Storage is no longer available. */ }
}
