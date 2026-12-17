import type { ReactNode } from 'react';

/**
 * What a roster tile says about its picture, on one plate over the picture's foot
 * (styles/operators/roster.css): at rest only the glyph's corner cell shows, and the plate
 * opens from it to the name, the facts and the glyph's own word while the pointer or the
 * keyboard is on the tile. A touch screen has no hover, so there the name and facts stay open.
 * `note` is what the reader asked the list for (the value it is sorted by) or must not miss (a
 * countdown): it stands in the picture's other corner, always.
 */
export default function RosterPlate({ name, nameLang, glyph, word, note, children }: {
  name: string; nameLang?: string;
  /** The class or type glyph, hidden from screen readers here: the word says it. */
  glyph?: ReactNode; word?: string;
  note?: ReactNode; children?: ReactNode;
}) {
  return <>
    <div className="roster-plate" data-bare={glyph ? undefined : ''}>
      <p className="op-name" lang={nameLang}>{name}</p>
      <div className="roster-plate-facts">{children}</div>
      {glyph && <span className="roster-plate-glyph" aria-hidden="true">{glyph}</span>}
      {word && <span className="roster-plate-word">{word}</span>}
    </div>
    {note && <div className="roster-note">{note}</div>}
  </>;
}
