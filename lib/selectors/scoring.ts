export type SuperMetaOperator = { id: string; name: string };

/** Recommendation inputs are release data; ownership comes only from the imported account. */
export interface SelectorCandidate {
  name: string;
  id: string;
  caster: boolean;
  supporter: boolean;
  talentReveal: boolean;
  arts: boolean;
  trueDamage: boolean;
  kukkikaze: number | null;
  community: number | null;
  mainSkills: number;
  subSkills: number;
  isModule: boolean;
  raModule: boolean;
}
export interface Recommendation {
  total: number;
  complete: boolean;
  owned: boolean;
  personalized: boolean;
  tone: 'negative' | 'middle' | 'great';
  lines: { label: string; points: number }[];
}
/** One scoring component of an operator's score, by kind: the page words it (SELECTORS_TEXT `line.*`). */
export type ScoreLineKind = 'kukkikaze' | 'kukkikazeOnly' | 'community' | 'communityOnly' | 'mainSkills' | 'subSkills'
  | 'isModule' | 'raModule' | 'reveal' | 'arts' | 'trueDamage' | 'superMeta';
export interface ScoreLine { kind: ScoreLineKind; count?: number; points: number }
/** An operator's score before the page words its lines. */
export interface Score extends Omit<Recommendation, 'lines'> { lines: ScoreLine[] }
/** The score with each line worded for the breakdown. */
export function wordScore(score: Score, word: (line: ScoreLine) => string): Recommendation {
  return { ...score, lines: score.lines.map(line => ({ label: word(line), points: line.points })) };
}
export interface SelectorPreferences {
  kukkikazeRating: boolean;
  communityRating: boolean;
  mainSkills: boolean;
  subSkills: boolean;
  likesIS: boolean;
  likesRA: boolean;
  arts: boolean | null;
  trueDamage: boolean | null;
  gameDestroyer: boolean | null;
  reveal: boolean | null;
}
export const DEFAULT_SELECTOR_PREFERENCES: SelectorPreferences = { kukkikazeRating: true, communityRating: true, mainSkills: true, subSkills: false, likesIS: false, likesRA: false, arts: null, trueDamage: null, gameDestroyer: null, reveal: null };
export function isSuperMeta(candidate: SelectorCandidate, superMetaOperators: readonly SuperMetaOperator[]) {
  return superMetaOperators.some(op => op.id === candidate.id) || (candidate.kukkikaze !== null && candidate.kukkikaze >= 7 && candidate.kukkikaze <= 7.2);
}
/** Null keeps a coverage answer linked to the imported account instead of freezing it. */
export function selectorCoverage(roster: SelectorCandidate[], ownedNames: readonly string[] | null, superMetaOperators: readonly SuperMetaOperator[]) {
  const names = new Set(ownedNames ?? []);
  const owned = roster.filter(op => names.has(op.name));
  return {
    arts: ownedNames !== null && owned.filter(op => op.caster || op.supporter).length <= 3,
    trueDamage: ownedNames !== null && !owned.some(op => op.trueDamage),
    gameDestroyer: ownedNames === null || owned.some(op => isSuperMeta(op, superMetaOperators))
      ? false : owned.some(op => ratingPoints(op.kukkikaze) === null) ? null : true,
    reveal: ownedNames === null || !owned.some(op => op.talentReveal),
  };
}
/** Community averages use the Power Scale's existing nearest-tenth display convention. */
export function ratingPoints(value: number | null): number | null {
  if (value === null || !Number.isFinite(value) || value < 5.8 || value > 7.2) return null;
  const tenth = Math.round(value * 10);
  return Math.min(2, (tenth - 63) * .25);
}
export function recommendation(candidate: SelectorCandidate, roster: SelectorCandidate[], ownedNames: readonly string[] | null, preferences: SelectorPreferences, superMetaOperators: readonly SuperMetaOperator[]): Score {
  const own = new Set(ownedNames ?? []);
  const gameDestroyer = isSuperMeta(candidate, superMetaOperators);
  const automatic = selectorCoverage(roster, ownedNames, superMetaOperators);
  const coverage = { arts: preferences.arts ?? automatic.arts, trueDamage: preferences.trueDamage ?? automatic.trueDamage,
    gameDestroyer: preferences.gameDestroyer ?? automatic.gameDestroyer, reveal: preferences.reveal ?? automatic.reveal };
  const lines: ScoreLine[] = [];
  const add = (kind: ScoreLineKind, points: number, count?: number) => lines.push({ kind, ...(count === undefined ? {} : { count }), points: Math.round(points * 100) / 100 });
  const kukki = ratingPoints(candidate.kukkikaze), community = ratingPoints(candidate.community);
  if (preferences.kukkikazeRating && kukki !== null) add(community === null ? 'kukkikazeOnly' : 'kukkikaze', kukki * (community === null ? 2 : 1));
  if (preferences.communityRating && community !== null) add(kukki === null ? 'communityOnly' : 'community', community * (kukki === null ? 2 : 1));
  if (preferences.mainSkills) add('mainSkills', candidate.mainSkills * .5, candidate.mainSkills);
  add('subSkills', preferences.subSkills ? candidate.subSkills * .1 : 0, candidate.subSkills);
  if (preferences.likesIS && candidate.isModule) add('isModule', 1);
  if (preferences.likesRA && candidate.raModule) add('raModule', 1);
  if (candidate.talentReveal && coverage.reveal) add('reveal', .25);
  if (candidate.arts && coverage.arts) add('arts', .5);
  if (candidate.trueDamage && coverage.trueDamage) add('trueDamage', .5);
  if (gameDestroyer && coverage.gameDestroyer) add('superMeta', 1);
  const total = Math.round(lines.reduce((sum, line) => sum + line.points, 0) * 100) / 100;
  const ratingsComplete = (!preferences.kukkikazeRating && !preferences.communityRating) || (preferences.kukkikazeRating && kukki !== null) || (preferences.communityRating && community !== null);
  return { total, complete: ratingsComplete && (!gameDestroyer || coverage.gameDestroyer !== null), owned: own.has(candidate.name), personalized: ownedNames !== null || !preferences.kukkikazeRating || !preferences.communityRating || !preferences.mainSkills || preferences.subSkills || preferences.likesIS || preferences.likesRA || [preferences.arts, preferences.trueDamage, preferences.gameDestroyer, preferences.reveal].some(value => value !== null),
    tone: total < 0 ? 'negative' : total < 5 ? 'middle' : 'great', lines };
}
export const pointLabel = (points: number) => `${points > 0 ? '+' : ''}${points}`;

/** Rank the displayed total, keeping equal scores alphabetical and unscored entries last. */
export function rankByRecommendation<T extends { name: string }>(operators: readonly T[], scores?: Record<string, Pick<Recommendation, 'total'>>): T[] {
  if (!scores) return [...operators];
  return [...operators].sort((a, b) =>
    ((scores[b.name]?.total ?? -Infinity) - (scores[a.name]?.total ?? -Infinity))
    || a.name.localeCompare(b.name, 'en'));
}

/** Pool totals sum every operator, including owned operators, without averaging. */
export function combinedRecommendation(operators: readonly { name: string }[], scores: Record<string, Omit<Recommendation, 'lines'>>): Recommendation {
  const members = operators.map(op => scores[op.name]);
  const total = Math.round(members.reduce((sum, score) => sum + (score?.total ?? 0), 0) * 100) / 100;
  return { total, complete: members.every(score => score?.complete), owned: members.every(score => score?.owned),
    personalized: members.some(score => score?.personalized), tone: total < 0 ? 'negative' : total < 5 ? 'middle' : 'great',
    lines: operators.map((op, index) => ({ label: op.name, points: members[index]?.total ?? 0 })) };
}
