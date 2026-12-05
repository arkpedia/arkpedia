export const CN_TICKET_NAMES: Record<string, string> = {
  '感谢庆典干员凭证': 'Celebration Operator Permit',
  '中坚高级干员调用凭证': 'Top Operator Transfer Permit - Kernel',
  '高级干员活动调用凭证': 'Special Event Transfer Permit',
  '高级干员调用凭证': 'Top Operator Transfer Permit',
};

export const CN_PACK_NAMES: Record<string, string> = {
  '调用凭证组合包': 'Rhodes Island Headhunting Pack',
  '中坚调用凭证组合包': 'Rhodes Island Headhunting Pack - Kernel',
};

const CJK_RE = /[\u4e00-\u9fff]/;

/** Clean English display title for a selector ticket key (returns original if already English). */
export function ticketDisplayName(name: string): string {
  return CN_TICKET_NAMES[name.trim()] ?? name;
}

export function englishSelectorTicketName(name: string, isPaid: boolean, cleanEventTitle: string): string | undefined {
  const mapped = CN_TICKET_NAMES[name.trim()];
  if (mapped) return mapped;
  if (!CJK_RE.test(name)) return undefined;
  return isPaid ? `${cleanEventTitle} 6★ Selector Permit` : `${cleanEventTitle} Free 6★ Selector`;
}

export function packDisplayName(packName: string | null): string | null {
  if (!packName) return null;
  const trimmed = packName.trim();
  return CN_PACK_NAMES[trimmed] ?? trimmed;
}

const PAST_GRACE_MS = 7 * 86_400_000;

/** Pure visibility filter evaluated at request/render time against the reader's clock. */
export function isSelectorCardVisible(card: { eventEndAt?: string | null }, nowMs: number | null): boolean {
  if (!card.eventEndAt || nowMs === null) return true;
  const endMs = Date.parse(card.eventEndAt);
  if (!Number.isFinite(endMs)) return true;
  return endMs >= nowMs - PAST_GRACE_MS;
}
