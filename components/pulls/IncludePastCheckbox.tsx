import { useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';

/** Whether past (unclaimed) rewards count toward the forecast: one saved setting, drawn
 *  inside the Past events frame beside the disclosure it belongs to, at every width
 *  (pages/pull-planner.tsx; a second copy beside the panel heading for phones went, since the
 *  frame shows on a phone too). A real checkbox in the .check primitive: #64 had turned
 *  it into a .tgl button, and the maintainer asked for the checkboxes back (2026-09-26). */
export function IncludePastCheckbox({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  const text = useSiteText(PULLS_TEXT);
  return <label className="check pulls-include-past"
    title={checked ? text('include.pastOn') : text('include.pastOff')}>
    <input type="checkbox" aria-label={text('include.pastOff')} checked={checked} onChange={event => onChange(event.target.checked)} />
    {text('include.label')}
  </label>;
}

/** Whether the Skin wishlist's OP is held back from the forecast and the banner budgets: the same
 *  "Include" setting, drawn the same way inside the Skin wishlist frame (pages/pull-planner.tsx). */
export function IncludeSkinsCheckbox({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  const text = useSiteText(PULLS_TEXT);
  return <label className="check pulls-include-past"
    title={checked ? text('include.skinsOn') : text('include.skinsOff')}>
    <input type="checkbox" aria-label={text('include.skinsLabel')} checked={checked} onChange={event => onChange(event.target.checked)} />
    {text('include.label')}
  </label>;
}
