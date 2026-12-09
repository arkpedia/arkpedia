import { useCallback } from 'react';
import type { Messages, TextCatalogue, TextParams } from '@/lib/i18n/siteText';
import { useSiteText } from '@/lib/i18n/useSiteText';

/**
 * A line a component keeps in state (a status, an error, a notice): its own message by key, worded
 * when it is shown so a language that arrives later still applies, or text from elsewhere (a
 * server's error) shown as it came.
 */
export type Notice<K extends string> = { key: K; params?: TextParams } | { text: string };

/** Thrown where the message is the component's own, so a catch can tell it from a server's text. */
export class NoticeError<K extends string> extends Error {
  constructor(readonly notice: Notice<K>) { super('key' in notice ? notice.key : notice.text); }
}

/** What a caught error says: the component's own message, an Error's text, or the fallback.
 *  An Error with no text says nothing (null), as its empty message always did. */
export function noticeOf<K extends string>(error: unknown, fallback: K): Notice<K> | null {
  if (error instanceof NoticeError) return error.notice as Notice<K>;
  return error instanceof Error ? (error.message ? { text: error.message } : null) : { key: fallback };
}

/** Words a kept notice in the reader's language; no notice is the empty string. */
export function useNoticeText<M extends Messages>(catalogue: TextCatalogue<M>): (notice: Notice<keyof M & string> | null) => string {
  const text = useSiteText(catalogue);
  return useCallback(notice => (!notice ? '' : 'key' in notice ? text(notice.key, notice.params) : notice.text), [text]);
}
