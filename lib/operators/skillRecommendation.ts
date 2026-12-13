/** What of a SkillRecommendationEntry (./operatorTypes) this reads. */
type Said = { mastery?: string | null; order?: string | null };

/** Format the six ranks offered by the guide editor only at display time.
 *  Stored orders, group keys and the English Admin preview stay canonical. */
export function masteryOrderLabel(order: string, locale?: string): string {
  const rank = ['1st', '2nd', '3rd', '4th', '5th', '6th'].indexOf(order) + 1;
  if (!rank) return order;
  switch (locale) {
    case 'de': return `${rank}.`;
    case 'es':
    case 'pt-PT': return `${rank}.ª`;
    case 'pt-BR':
    case 'it': return `${rank}ª`;
    case 'fr': return rank === 1 ? '1re' : `${rank}e`;
    case 'ru': return `${rank}-й`;
    case 'ja': return `${rank}位`;
    case 'ko': return `${rank}순위`;
    case 'zh-CN':
    case 'zh-TW': return `第${rank}`;
    case 'id':
    case 'ms': return `ke-${rank}`;
    case 'th': return `ที่ ${rank}`;
    case 'vi': return `Thứ ${rank}`;
    case 'hi': return ['पहली', 'दूसरी', 'तीसरी', 'चौथी', 'पाँचवीं', 'छठी'][rank - 1];
    default: return order;
  }
}

/**
 * Whether an operator's skill recommendations tell its skills apart, and so are worth a
 * badge beside each skill's name. 91 operators rank theirs ("1st", "2nd", with a reason)
 * or recommend some skills and not others. 38 give every skill the same "M3" and no order
 * (Pepe, 2026-09-29), which says nothing about any one skill; beside the name, the M3
 * mastery icon then read as a second copy of the level the skill-level control shows.
 */
export function recommendationsTellApart(skills: readonly { recommendation?: readonly Said[] | null }[]): boolean {
  const shown = skills.map((skill) => (skill.recommendation ?? []).filter((entry) => entry.mastery || entry.order));
  if (shown.some((entries) => entries.some((entry) => entry.order))) return true;
  const said = shown.map((entries) => entries.map((entry) => entry.mastery ?? '').join(','));
  return new Set(said).size > 1;
}

/** A mastery level alone is a placeholder, not an editorial priority. */
export function hasMasteryPriority(entry: { priority?: string | null; order?: string | null }): boolean {
  return entry.priority === 'main' || entry.priority === 'sub' || Boolean(entry.order?.trim());
}

/** Keep explicit notes such as "no masteries to consider", but hide empty placeholders. */
export function hasMasteryGuidance(entry: { priority?: string | null; order?: string | null; explanation?: string | null }): boolean {
  return hasMasteryPriority(entry) || Boolean(entry.explanation?.trim());
}

/** The fields of a recommendation the Mastery priorities list reads. */
type Ranked = { mastery?: string | null; order?: string | null; priority?: string | null; explanation?: string | null };
export interface MasteryPriorityRow<E extends Ranked> { skillIndex: number; iconPath: string | null; entry: E }
export interface MasteryPriorityGroup<E extends Ranked> { order: string; entries: MasteryPriorityRow<E>[] }

/**
 * An operator's mastery recommendations as the operator page lists them: every entry that
 * says something (hasMasteryGuidance), grouped by its order ("1st", "2nd", "—" for none),
 * groups by the order's number, Main before Sub inside a group. Admin's live preview
 * calls the same function with the draft in place, so the two cannot drift.
 */
export function masteryPriorityGroups<E extends Ranked>(
  skills: readonly { recommendation?: readonly E[] | null }[],
  iconOf: (skillIndex: number) => string | null,
): MasteryPriorityGroup<E>[] {
  const rows: MasteryPriorityRow<E>[] = [];
  skills.forEach((skill, skillIndex) => {
    const iconPath = iconOf(skillIndex);
    (skill.recommendation ?? []).filter(hasMasteryGuidance).forEach(entry => {
      rows.push({ skillIndex, iconPath, entry });
    });
  });

  const priorityRank = (p: string | null | undefined) => (p === 'main' ? 0 : p === 'sub' ? 1 : 2);
  const byOrder = new Map<string, MasteryPriorityRow<E>[]>();
  for (const row of rows) {
    const key = row.entry.order || '—';
    if (!byOrder.has(key)) byOrder.set(key, []);
    byOrder.get(key)!.push(row);
  }
  for (const group of byOrder.values()) {
    group.sort((a, b) => priorityRank(a.entry.priority) - priorityRank(b.entry.priority));
  }
  // Groups themselves sorted by the order's parsed numeric value --
  // stable within a group per the sort above, and stable across groups
  // that happen to parse to the same number for the same reason.
  return Array.from(byOrder.entries())
    .sort(([orderA], [orderB]) => (parseInt(orderA, 10) || 0) - (parseInt(orderB, 10) || 0))
    .map(([order, entries]) => ({ order, entries }));
}
