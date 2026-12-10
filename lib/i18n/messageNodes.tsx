import { Fragment, type ReactNode } from 'react';
import type { TextParams } from './siteText';

const MARK = '';
const SLOT = new RegExp(`${MARK}([A-Za-z][A-Za-z0-9]*)${MARK}`);

/**
 * A message with React nodes in its placeholders: a bold name, a link. The translation
 * decides where each node goes, so a language that puts the name last still can.
 *
 *   withNodes(params => text('sync.intro', params), { server: <strong>{name}</strong> })
 *
 * Each node's placeholder is handed to the message as a private-use marker, then the
 * formatted text is cut at the markers and the nodes put in their places.
 */
export function withNodes(say: (params: TextParams) => string, nodes: Record<string, ReactNode>, params: TextParams = {}): ReactNode {
  const marked = Object.fromEntries(Object.keys(nodes).map(name => [name, `${MARK}${name}${MARK}`]));
  const parts = say({ ...params, ...marked }).split(SLOT);
  // split with one capture group alternates text and node names: text, name, text, ...
  return parts.map((part, index) => index % 2
    ? <Fragment key={index}>{nodes[part]}</Fragment>
    : part);
}
