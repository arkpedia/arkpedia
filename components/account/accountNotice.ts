import { SaidError, type Said } from '@/lib/i18n/said';
import { NoticeError, type Notice } from '@/components/community/notice';
import type { SyncKind } from '@/lib/cloud-account/SyncProvider';
import type { UsernameKind } from '@/lib/cloud-account/profile';
import type { NativeKind } from '@/lib/cloud-account/native-client';
import type { AvatarKind } from '@/lib/account/profileAvatar';
import type { ExportKind } from '@/lib/account/exportFiles';
import type { ACCOUNT_TEXT } from './strings';
import { ACCOUNT_SHARED_TEXT } from './sharedStrings';

export type AccountKey = keyof typeof ACCOUNT_TEXT.messages & string;
export type AccountNotice = Notice<AccountKey>;
/** The account messages every page loads (sharedStrings.ts): every page loads this file too. */
export type SharedAccountKey = keyof typeof ACCOUNT_SHARED_TEXT.messages & string;

/** The kinds lib/cloud-account and lib/account say on their own. Each kind is its message's key
 *  in the shared part, so a kind with no message there fails to compile here. */
type OwnKind = SyncKind | UsernameKind | NativeKind | AvatarKind | ExportKind;
const EVERY_KIND_HAS_A_MESSAGE: OwnKind extends SharedAccountKey ? true : never = true;
void EVERY_KIND_HAS_A_MESSAGE;
const OWN = /^(?:sync|save|archives|username|native|avatar|archive)\./;
const isOwn = (kind: string): kind is OwnKind => OWN.test(kind) && Object.hasOwn(ACCOUNT_SHARED_TEXT.messages, kind);

/** What cloud saving said, as a notice: its own kind worded here, or a server's text as it came. */
export const accountSaid = (said: Said<SyncKind> | null): AccountNotice | null => (!said ? null : 'kind' in said ? { key: said.kind } : { text: said.text });

/** A caught error as a notice: this page's own message, an account helper's kind, an Error's text
 *  (a server's, or another feature's English), or the fallback. An Error with no text says
 *  nothing (null), as its empty message always did. */
export function accountNotice<F extends AccountKey>(error: unknown, fallback: F): Notice<OwnKind | F> | null {
  if (error instanceof NoticeError) return error.notice as Notice<OwnKind | F>;
  if (error instanceof SaidError && isOwn(error.kind)) return { key: error.kind };
  return error instanceof Error ? (error.message ? { text: error.message } : null) : { key: fallback };
}
