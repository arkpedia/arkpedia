import { SaidError, type Said } from '@/lib/i18n/said';
import { NoticeError, type Notice } from '@/components/community/notice';
import type { SyncKind } from '@/lib/cloud-account/SyncProvider';
import type { UsernameKind } from '@/lib/cloud-account/profile';
import type { NativeKind } from '@/lib/cloud-account/native-client';
import type { AvatarKind } from '@/lib/account/profileAvatar';
import type { ExportKind } from '@/lib/account/exportFiles';
import { ACCOUNT_TEXT } from './strings';

export type AccountKey = keyof typeof ACCOUNT_TEXT.messages & string;
export type AccountNotice = Notice<AccountKey>;

/** The kinds lib/cloud-account and lib/account say on their own. Each kind is its message's key,
 *  so a kind with no message fails to compile here. */
type OwnKind = SyncKind | UsernameKind | NativeKind | AvatarKind | ExportKind;
const EVERY_KIND_HAS_A_MESSAGE: OwnKind extends AccountKey ? true : never = true;
void EVERY_KIND_HAS_A_MESSAGE;
const OWN = /^(?:sync|save|archives|username|native|avatar|archive)\./;
const isOwn = (kind: string): kind is OwnKind => OWN.test(kind) && Object.hasOwn(ACCOUNT_TEXT.messages, kind);

/** What cloud saving said, as a notice: its own kind worded here, or a server's text as it came. */
export const accountSaid = (said: Said<SyncKind> | null): AccountNotice | null => (!said ? null : 'kind' in said ? { key: said.kind } : { text: said.text });

/** A caught error as a notice: this page's own message, an account helper's kind, an Error's text
 *  (a server's, or another feature's English), or the fallback. An Error with no text says
 *  nothing (null), as its empty message always did. */
export function accountNotice(error: unknown, fallback: AccountKey): AccountNotice | null {
  if (error instanceof NoticeError) return error.notice as AccountNotice;
  if (error instanceof SaidError && isOwn(error.kind)) return { key: error.kind };
  return error instanceof Error ? (error.message ? { text: error.message } : null) : { key: fallback };
}
