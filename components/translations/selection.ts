import type { TranslationIndex } from '@/lib/i18n/review/index';
import { sameTranslation, type TranslationRef } from '@/lib/i18n/review/model';

const excluded = [
  'input', 'textarea', 'select', '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]', '[role="searchbox"]', '[data-private]', '[data-translation-tools]',
  '.account-dialog:not([data-published-translation])', '[class*="account-"]:not([data-published-translation]):not(.account-dialog-body)', '[class*="import-"]',
  '.user-content', '[data-profile]', 'form', 'script', 'style', 'noscript', 'template', '[hidden]',
].join(',');
export const interactive = 'a[href],button,summary,input,textarea,select,[role="button"],[role="link"]';

export interface PickedText {
  element: HTMLElement;
  refs: TranslationRef[];
  /** Never mark an entire parent for a single text node next to other words. */
  whole: boolean;
}

function eligible(node: Node) {
  const element = node instanceof HTMLElement ? node : node.parentElement;
  if (!element || element.closest(excluded)) return null;
  return element;
}

/** A selection is only a pointer. Resolve the whole registered passage on the
 * device, including a status term or linked phrase inside it. Do not copy a
 * selection, a DOM address or interpolated values into the report. */
export function pickText(index: TranslationIndex, node: Node): PickedText | null {
  let element = eligible(node);
  if (!element) return null;
  // Resolve a donor before looking up a highlighted fragment or a common
  // label. Only a canonical public passage with unchanged text qualifies.
  let parent: HTMLElement | null = element;
  for (let depth = 0; parent && depth < 6; depth++, parent = parent.parentElement) {
    if (parent.matches('body,main,#page-content,#__next,section,nav,article,ul,ol,table,dialog')) break;
    const owner = index.ownerFor(parent);
    if (owner && !parent.querySelector('input,textarea,select,[contenteditable],[data-private]')) {
      return { element: parent, refs: [owner], whole: true };
    }
  }
  // A formatted fragment may happen to be a label elsewhere on this page.
  // Resolve the enclosing sentence, while leaving linked glossary terms alone.
  const fragment = element.matches('.op-stat-highlight, #operator-voiceLines em, #operator-files em');
  if (fragment && element.parentElement) element = element.parentElement;
  const text = !fragment && node.nodeType === Node.TEXT_NODE ? node.nodeValue : null;
  const own = text?.trim() ? index.find(text) : [];
  const start = element;
  for (let depth = 0; element && depth < 6 && !element.matches('body,main,#page-content,#__next'); depth++) {
    if (element.childElementCount > 32 || element.matches('section,nav,article,ul,ol,table,dialog')) break;
    const content = element.textContent?.trim();
    if (content && content.length <= 30000 && !element.querySelector('input,textarea,select,[contenteditable],[data-private]')) {
      const refs = index.find(content);
      if (refs.length) return { element, refs, whole: true };
    }
    if (own.length) return { element: start, refs: own, whole: false };
    element = element.parentElement;
  }
  return null;
}

export function selectionTarget(index: TranslationIndex) {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return;
  const range = selection.getRangeAt(0);
  if (!eligible(range.startContainer) || !eligible(range.endContainer)) return;
  const pick = pickText(index, range.commonAncestorContainer);
  if (!pick) return;
  const box = range.getBoundingClientRect();
  if (!box.width || !box.height) return;
  // A DOM offset is relative to a text node, even inside a long formatted file.
  // Keep only the length of the prefix to centre the canonical excerpt.
  let offset = range.startOffset;
  if (pick.whole && range.startContainer !== pick.element.firstChild) {
    const prefix = range.cloneRange();
    prefix.selectNodeContents(pick.element);
    prefix.setEnd(range.startContainer, range.startOffset);
    offset = prefix.toString().length;
  }
  return { ...pick, box, offset };
}

/** Hit-test a character for a click on text beside other nodes. Respect every
 * ordinary link, hover card and touch interaction outside deliberate editing. */
export function pointerTarget(index: TranslationIndex, event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element) || !eligible(target)) return null;
  const point = document.caretPositionFromPoint?.(event.clientX, event.clientY);
  const node = point?.offsetNode ?? document.caretRangeFromPoint?.(event.clientX, event.clientY)?.startContainer;
  return pickText(index, node && target.contains(node) ? node : target);
}

export function hasRef(refs: TranslationRef[], ref: TranslationRef) {
  return refs.some(item => sameTranslation(item, ref));
}

/** No DOM work on pages without flags. With flags, scan once in bounded
 * slices, then inspect only changed branches. Never wrap React-owned text. */
export function observeFlags(index: TranslationIndex, refs: TranslationRef[], hint: string, admin: boolean, className: string) {
  if (!refs.length) return;
  const flags = new Map(refs.map(ref => [ref.document + '\n' + ref.key, ref]));
  const active = new Map<HTMLElement, () => void>();
  const queue = new Set<Node>();
  let frame = 0;
  let walker: TreeWalker | null = null;

  function clear(element: HTMLElement) {
    active.get(element)?.();
    active.delete(element);
  }
  function check(node: Node) {
    if (!node.nodeValue?.trim()) return;
    const picked = pickText(index, node);
    if (!picked || !picked.whole || picked.refs.length !== 1 || active.has(picked.element)) return;
    const { element, refs: [ref] } = picked;
    const flagged = flags.get(ref.document + '\n' + ref.key);
    if (!flagged || !sameTranslation(flagged, ref)) return;
    const attr = (name: string, value: string) => {
      if (element.hasAttribute(name)) return () => {};
      element.setAttribute(name, value);
      return () => { if (element.getAttribute(name) === value) element.removeAttribute(name); };
    };
    const undo = [attr('title', hint), attr('aria-description', hint), attr('data-translation-flag', admin ? 'pending' : 'confirmed')];
    if (admin && !element.closest(interactive) && !element.querySelector(interactive)) undo.push(attr('tabindex', '0'));
    element.classList.add(className);
    active.set(element, () => { element.classList.remove(className); for (const remove of undo) remove(); });
  }
  function sweep() {
    frame = 0;
    let budget = 150;
    while (budget-- > 0) {
      if (walker) {
        const node = walker.nextNode();
        if (node) { if (node.isConnected) check(node); continue; }
        walker = null;
      }
      const node = queue.values().next().value;
      if (!node) return;
      queue.delete(node);
      if (!node.isConnected) continue;
      if (node.nodeType === Node.TEXT_NODE) check(node);
      else if (eligible(node)) walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    }
    frame = requestAnimationFrame(sweep);
  }
  function schedule(node: Node) {
    if (node.isConnected) queue.add(node);
    if (!frame && queue.size) frame = requestAnimationFrame(sweep);
  }
  const observer = new MutationObserver(changes => {
    for (const element of active.keys()) {
      const stillUnique = index.ownerFor(element) || index.find(element.textContent ?? '').length === 1;
      if (!element.isConnected || !stillUnique || changes.some(change => element.contains(change.target))) {
        clear(element);
        schedule(element);
      }
    }
    for (const change of changes) {
      if (change.type === 'characterData') schedule(change.target);
      else change.addedNodes.forEach(schedule);
    }
  });
  observer.observe(document.body, { characterData: true, childList: true, subtree: true });
  schedule(document.body);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const element of active.keys()) clear(element);
  };
}
