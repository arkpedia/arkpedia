import type { StoryLine } from './nativeStory';
import type { RegionalLanguage } from './storyLanguages';

type SpeakerCase = {
  editions?:RegionalLanguage[];
  count:number;
  rows:number[];
  speaker:string;
  useLabelAt?:number;
} & ({ other:string; otherAt:number } | { conflictingLabel:string; useLabelAt:number });

// Reviewed against the pinned five scripts and the focused portrait. Each
// witness is another line in this exact section. Do not infer speakers from
// translated spellings elsewhere, or discard intentional titles and aliases.
const conflicts:Record<string,SpeakerCase[]> = {
  'obt/main/level_st_13-02': [{
    editions:['kr'], count:369, rows:[244], speaker:'Mon3tr?', other:'Mon3tr', otherAt:241, useLabelAt:240,
  }],
  'obt/main/level_main_14-06_end': [{
    editions:['jp'], count:213, rows:[41], speaker:'Victorian Soldier', other:'Victorian Officer', otherAt:40, useLabelAt:37,
  }],
  'activities/act5d0/level_act5d0_04_end': [{
    count:74, rows:[14], speaker:'Croissant', other:'Bison', otherAt:16,
  }],
  'activities/act5d0/level_act5d0_06_end': [{
    editions:['cn','tw'], count:114, rows:[98], speaker:'Texas', other:'Exusiai', otherAt:97, useLabelAt:95,
  }],
  'activities/act5d0/level_act5d0_09_beg': [{
    editions:['kr'], count:135, rows:[134], speaker:'Rat King', other:'Mafioso', otherAt:133, useLabelAt:132,
  }],
  'activities/act13d0/level_act13d0_st03': [{
    editions:['kr'], count:187, rows:[107], speaker:'Purestream', other:'Elysium', otherAt:105, useLabelAt:101,
  }],
  'activities/act13d0/level_act13d0_st04': [{
    editions:['kr'], count:300, rows:[132], speaker:'Sarkaz Warrior', other:'Leithanian Infected', otherAt:127, useLabelAt:130,
  }],
  'activities/act13d5/level_act13d5_08_beg': [{
    editions:['jp'], count:294, rows:[131], speaker:'Maria', other:'Zofia', otherAt:132,
  }],
  'activities/act14side/level_act14side_08_end': [{
    editions:['kr'], count:407, rows:[132], speaker:'Enya', other:'Ensia', otherAt:131, useLabelAt:126,
  }],
  'activities/act17mini/level_act17mini_st03': [{
    editions:['jp'], count:324, rows:[30], speaker:'Bean Sprout', other:'Odd Passerby', otherAt:28, useLabelAt:29,
  }],
  'activities/act29side/level_act29side_08_beg': [{
    editions:['kr'], count:173, rows:[39], speaker:'Vivian', other:'Viviana', otherAt:35, useLabelAt:41,
  }],
  'activities/act44side/level_act44side_st01': [{
    // The vendor (4199_makiri) keeps speaking in the same pose. Mifune
    // (npc_1896) does not enter until the following section.
    editions:['kr'], count:215, rows:[184], speaker:'Yatai Vendor', conflictingLabel:'미후네', useLabelAt:185,
  }],
  'obt/memory/story_hsguma_1_1': [{
    editions:['kr'], count:281, rows:[77,170,172,174,194,196,197,198,199,200],
    speaker:'Ah Sam', other:'Ah Hsiang', otherAt:71, useLabelAt:76,
  }],
  'obt/memory/story_iana_1_1': [{
    editions:['kr'], count:305, rows:[225], speaker:'Iana', other:'Young Durin', otherAt:224, useLabelAt:228,
  }, {
    editions:['kr'], count:305, rows:[301], speaker:'Blitz', other:'Iana', otherAt:300, useLabelAt:302,
  }],
  'obt/memory/story_flower_2_1': [{
    // The two parts of Perfumer's speech must remain a single utterance.
    editions:['kr'], count:195, rows:[50], speaker:'Perfumer', other:'Pallas', otherAt:49, useLabelAt:51,
  }],
  'obt/memory/story_tachak_1_1': [{
    count:265, rows:[141], speaker:'Alsu', other:'Anwar', otherAt:144,
  }],
};

const reviews = (path:string) => Object.hasOwn(conflicts, path) ? conflicts[path] : [];

// The source can deliberately withhold a speaker until a later reveal.
// Preserve its lettering but do not spoil the identity in the link or icon.
export function unnamedSpeaker(line:StoryLine) {
  return !!(line.person && line.speaker && /^[?？⁇.．…。\s]+$/u.test(line.speaker));
}

function concealed(lines:StoryLine[]) {
  const result = new Set<number>();
  lines.forEach((line, i) => { if (unnamedSpeaker(line)) result.add(i); });
  return result;
}

/** In two scenes all four other scripts, the focused actor and their next
 * reply disagree with the EN label. Keep the printed label but omit its link
 * even when English is being shown as a fallback. */
export function unlinkedEnglishSpeakers(source:StoryLine[], path:string) {
  const unlinked = concealed(source);
  for (const review of reviews(path)) {
    if (review.editions || !('otherAt' in review) || source.length !== review.count ||
        source[review.otherAt].speaker !== review.other) continue;
    for (const i of review.rows) if (source[i].speaker === review.speaker) unlinked.add(i);
  }
  return unlinked.size ? unlinked : undefined;
}

/** Keep canonical IDs immutable. When the actor and the regional speaker
 * agree against EN, the source name stands alone without an unrelated link.
 * When the EN actor is confirmed, use its verified same-script label. */
export function reconcileSpeakers(source:StoryLine[], lines:StoryLine[], language:RegionalLanguage, path:string) {
  const unlinked = concealed(lines);
  for (const review of reviews(path)) {
    if (source.length !== review.count || (review.editions && !review.editions.includes(language))) continue;
    const { speaker, useLabelAt } = review;
    for (const i of review.rows) {
      if (source[i].speaker !== speaker || !lines[i].speaker) continue;
      if ('otherAt' in review) {
        if (source[review.otherAt].speaker !== review.other || lines[i].speaker !== lines[review.otherAt].speaker) continue;
      } else if (lines[i].speaker !== review.conflictingLabel) continue;
      if (useLabelAt !== undefined && source[useLabelAt].speaker === speaker &&
          source[useLabelAt].person === source[i].person && lines[useLabelAt].speaker && lines[useLabelAt].speaker !== lines[i].speaker) {
        lines[i] = { ...lines[i], speaker:lines[useLabelAt].speaker };
      } else unlinked.add(i);
    }
  }
  return unlinked;
}
