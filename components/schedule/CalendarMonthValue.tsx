import type { ReactNode } from 'react';
import type { SelectOption } from '@/components/ui/StyledSelect';

/** The twelve months' names in `locale`, long ("September") and short ("Sep"). English keeps
 *  three letters for the short form: en-GB's own is "Sept", one wider than the phone fits. */
export function monthNames(locale: string): { long: string[]; short: string[] } {
  const month = (form: 'long' | 'short') => Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(locale, { month: form, timeZone: 'UTC' }).format(Date.UTC(2026, i, 15)));
  const long = month('long');
  return { long, short: locale.startsWith('en') ? long.map(name => name.slice(0, 3)) : month('short') };
}

/**
 * A closed menu's text that holds one width whatever is picked: every value it can show
 * sits in the same grid cell, hidden, under the one shown, so the trigger is as wide as
 * the widest of them in whatever face is drawing (Rajdhani, or the fallback before it
 * arrives). The /schedule calendar's arrows and Today sit after the month and the year,
 * and a trigger as wide as its own value moved them at every step (MAY 85px, SEPTEMBER
 * 153px at 1440; a px min-width lost to the StyledSelect root's min-width: 0).
 * row-alignment.spec.ts steps through every month and fails a control that moves.
 */
function Steady({ shown, all, className, hidden }: { shown: string; all: string[]; className?: string; hidden?: boolean }): ReactNode {
  return (
    <span className={`cal-steady ${className ?? ''}`} aria-hidden={hidden || undefined}>
      {all.map((value) => <span key={value} className="cal-steady-sizer" aria-hidden="true">{value}</span>)}
      <span>{shown}</span>
    </span>
  );
}

/**
 * The closed month menu's text, for a title-size StyledSelect (the /schedule calendar's
 * month, and its specimen on /dev/ui): the full name, and on a phone its short name
 * (monthNames) in its place. The calendar's head gives the month what is left of the line
 * after the two month steps and the year, and at 390px that is 105px, against the 109px
 * SEPTEMBER needs in Rajdhani (75 of them at 360). The full name stays in the trigger
 * for a screen reader, visually hidden; the short one is aria-hidden. The swap is CSS
 * (styles/schedule/timeline.css, 440px and under), so the server render and hydration
 * agree at every width. Both hold the width of the widest month (Steady, above).
 */
export function monthValueRenderer(names: { long: string[]; short: string[] }) {
  return function renderMonthValue(option: SelectOption) {
    const short = names.short[names.long.indexOf(option.label)] ?? option.label;
    return (
      <>
        <Steady className="cal-month-full" shown={option.label} all={names.long} />
        <Steady className="cal-month-short" shown={short} all={names.short} hidden />
      </>
    );
  };
}

/** The closed year menu's text at the width of the widest year it offers (the digits of
 *  Rajdhani are not all one width: 2026 and 2027 differ by 2px). */
export function steadyValue(all: string[]) {
  return function renderSteadyValue(option: SelectOption) {
    return <Steady shown={option.label} all={all} />;
  };
}
