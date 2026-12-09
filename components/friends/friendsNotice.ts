import { SaidError, type Said } from '@/lib/i18n/said';
import type { Notice } from '@/components/community/notice';
import type { FriendFileKind } from '@/lib/account/friendFile';
import type { SharedFriendKind } from '@/lib/friends/useSharedFriends';
import type { FRIENDS_TEXT } from './strings';

export type FriendsKey = keyof typeof FRIENDS_TEXT.messages & string;
export type FriendsNotice = Notice<FriendsKey>;

/** Each kind the following and friend-file code says on its own, and its message. */
const SAID: Record<SharedFriendKind | FriendFileKind, FriendsKey> = {
  loadFailed: 'shared.loadFailed', invalidLink: 'shared.invalidLink', tooMany: 'shared.tooMany', profileFailed: 'shared.profileFailed',
  buildsUnreadable: 'file.buildsUnreadable', tooLarge: 'file.tooLarge', notJson: 'file.notJson', notExport: 'file.notExport', damaged: 'file.damaged',
};

/** What following said, as a notice: its own kind worded here, or a server's text as it came. */
export const friendsSaid = (said: Said<SharedFriendKind> | null): FriendsNotice | null => (!said ? null : 'kind' in said ? { key: SAID[said.kind] } : { text: said.text });

/** A caught error as a notice: the code's own kind, an Error's text, or the fallback. An Error
 *  with no text says nothing (null), as its empty message always did. */
export function friendsNotice(error: unknown, fallback: FriendsKey): FriendsNotice | null {
  if (error instanceof SaidError && Object.hasOwn(SAID, error.kind)) return { key: SAID[error.kind as keyof typeof SAID] };
  return error instanceof Error ? (error.message ? { text: error.message } : null) : { key: fallback };
}
