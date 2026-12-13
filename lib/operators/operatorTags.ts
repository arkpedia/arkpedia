/** Operator records can arrive with Chinese tags before the Global client ships.
 * Keep lookup and filtering on the original record. Only the two profile rows use
 * these aliases, matching the recruitment table plus the roster-only Soar tag. */
const clientTags = {
  Starter: '新手',
  Support: '支援',
  DPS: '输出',
  AoE: '群攻',
  Survival: '生存',
  Shift: '位移',
  Slow: '减速',
  Healing: '治疗',
  Soar: '高空',
  'Crowd-Control': '控场',
  Defense: '防护',
  'DP-Recovery': '费用回复',
  Summon: '召唤',
  Debuff: '削弱',
  'Fast-Redeploy': '快速复活',
  Nuker: '爆发',
  Elemental: '元素',
  Robot: '支援机械',
} as const;

type Tag = keyof typeof clientTags;
type TagKey = `tag.${Tag}`;
const tags = Object.keys(clientTags) as Tag[];
const names = new Map<string, Tag>();
for (const tag of tags) {
  names.set(tag, tag);
  names.set(clientTags[tag], tag);
}

export const OPERATOR_TAG_TEXT = Object.fromEntries(tags.map(tag => [`tag.${tag}`, tag])) as Record<TagKey, string>;

export function operatorTagLabels(raw: readonly string[] | undefined, text: (key: TagKey) => string) {
  const labels = new Map<string, string>();
  for (const value of raw ?? []) {
    const tag = value.trim();
    if (!tag) continue;
    const known = names.get(tag);
    labels.set(known ?? tag, known ? text(`tag.${known}`) : tag);
  }
  return [...labels];
}
