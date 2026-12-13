import { sourceHash } from '../siteText';
import { operatorAddress, operatorEmphasis } from '../operatorAddress';
import { translationVersion, type TranslationRef } from './model';

const normalized = (text: string) => sourceHash(text.trim().replace(/\s+/g, ' '));

/** A bounded, page-local reverse lookup for strings that existing components
 * pass straight to buttons, headings and text nodes. No invisible characters,
 * HTML injection or DOM rewrites. Interpolated values are never retained. Dynamic
 * parameters (names, counts…) never enter a report or a translation key. */
export class TranslationIndex {
  private readonly shown = new Map<string, Map<string, TranslationRef>>();

  // Only public templates and game text. Never retain a DOM selection, a page URL
  // or a string after substitution of names, quantities and other parameters.
  private readonly wording = new WeakMap<TranslationRef, string>();
  private readonly owners = new WeakMap<HTMLElement, TranslationRef>();

  constructor(readonly language: string, private readonly includeMissing = false) {}

  record(document: string, key: string, source: string, value: string, rendered = value) {
    if ((!value && !this.includeMissing) || !rendered?.trim() || !source?.trim()) return;
    this.register({ language: this.language, document, key, version: translationVersion(source, value || source) }, rendered, value);
  }

  /** Match the published passage, keeping the exact editor value for its
   * revision. The operator address is a fixed title, never a player's name.
   * Each paragraph still points to the entire line. */
  passage(document: string, key: string, source: string, value: string) {
    if ((!value && !this.includeMissing) || !source.trim()) return;
    const raw = value || source;
    const shown = document.startsWith('operator:')
      ? operatorAddress(raw, value ? this.language : undefined).replace(operatorEmphasis, '')
      : raw;
    if (!shown.trim()) return;
    const ref = { language: this.language, document, key, version: translationVersion(source, raw) };
    // An exact element owner must still have an excerpt after the bounded
    // text lookup has seen fifty other uses of this wording.
    this.wording.set(ref, shown);
    this.register(ref, shown);
    if (shown.includes('\n')) {
      for (const line of shown.split('\n')) {
        if (line.trim().length >= 6) this.register({ ...ref }, line, line);
      }
    }
    return ref;
  }

  /** A repeated public line can have hundreds of donors. Its renderer knows
   * the exact canonical reference even when the bounded text search cannot
   * disambiguate it. Keep that identity off the DOM and release it on unmount. */
  passageRef(document: string, key: string, source: string, value: string) {
    const ref = this.passage(document, key, source, value);
    if (!ref) return;
    let previous: HTMLElement | null = null;
    return (element: HTMLElement | null) => {
      if (previous && this.owners.get(previous) === ref) this.owners.delete(previous);
      if (element) this.owners.set(element, ref);
      previous = element;
    };
  }

  ownerFor(element: HTMLElement) {
    const ref = this.owners.get(element);
    return ref && element.textContent === this.wording.get(ref) ? ref : undefined;
  }

  register(ref: TranslationRef, rendered: string, wording?: string) {
    if (!rendered || ref.language !== this.language) return;
    const hash = normalized(rendered);
    let matches = this.shown.get(hash);
    if (!matches) {
      // Dropping an older match could make a duplicate look unique.
      if (this.shown.size >= 4500) return;
      matches = new Map();
      this.shown.set(hash, matches);
    }
    if (matches.size < 50) {
      matches.set(ref.document + '\n' + ref.key, ref);
      if (wording) this.wording.set(ref, wording);
    }
  }

  excerpt(ref: TranslationRef, offset = 0): string {
    const value = this.wording.get(ref) ?? '';
    const words = Array.from(value.trim());
    const start = Math.max(0, Math.min(words.length - 180, Array.from(value.slice(0, offset)).length - 55));
    return (start ? '…' : '') + words.slice(start, start + 180).join('') + (words.length > start + 180 ? '…' : '');
  }

  find(rendered: string): TranslationRef[] {
    return [...this.shown.get(normalized(rendered))?.values() ?? []];
  }
}

export const REVIEW_UPDATE = 'arkpedia:translation-saved';
