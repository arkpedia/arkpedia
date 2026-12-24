import { useState, type ReactNode } from 'react';
import type { Artwork, Section } from '../lib/archive';
import ArtworkDialog from './ArtworkDialog';

/** View a single illustration in place. The trigger remains mounted for focus return. */
export default function ArtworkButton({ item, section, label, className = '', bare = true, children }: {
  item: Artwork; section?: Section; label?: string; className?: string; bare?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={bare ? `btn-bare ${className}` : className} aria-haspopup="dialog"
      aria-label={label ?? `View artwork for ${item.name}`} onClick={() => setOpen(true)}>
      {children}
    </button>
    {open && <ArtworkDialog item={item} section={section} close={() => setOpen(false)} />}
  </>;
}
