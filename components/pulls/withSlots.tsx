import { Fragment, type ReactNode } from 'react';

const MARK = '\u0000';

/** A placeholder's value that stands for an element: `say('key', { link: slot('link') })`. */
export const slot = (name: string) => `${MARK}${name}${MARK}`;

/**
 * A message with elements inside it (a link, a bold figure, drawn stars), wherever its
 * language puts them: the text from `say` with `slot` values, and the element for each slot.
 */
export function withSlots(text: string, elements: Record<string, ReactNode>): ReactNode {
  return text.split(new RegExp(`${MARK}(\\w+)${MARK}`)).map((part, index) => (index % 2 ? <Fragment key={index}>{elements[part]}</Fragment> : part));
}
