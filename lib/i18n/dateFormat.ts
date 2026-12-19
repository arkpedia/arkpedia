const options = {
  day: { day: 'numeric', month: 'short', year: 'numeric' },
  monthDay: { day: 'numeric', month: 'short' },
  monthYear: { month: 'short', year: 'numeric' },
  minute: { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

const formats = new Map<string, Intl.DateTimeFormat>();

/** Format in the site language and the caller's zone (undefined for the device's).
 * Cache native formatters because charts can have hundreds of labels in one render. */
export function formatShortDate(
  instant: Date | number,
  locale: string,
  { timeZone, precision = 'day' }: { timeZone: string | undefined; precision?: keyof typeof options },
): string {
  // Date#toLocaleDateString returns the invalid date text where Intl would throw.
  if (instant instanceof Date && Number.isNaN(instant.getTime())) return instant.toString();
  const key = `${locale}|${timeZone}|${precision}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { ...options[precision], timeZone });
    formats.set(key, format);
  }
  const label = format.format(instant);
  if (locale !== 'en-GB') return label;
  // WebKit can write “30 Sep 2026 at 23:30 UTC” where Node uses
  // “30 Sept 2026, 23:30 UTC”. Keep both text and titles stable at hydration.
  const date = label.replace(/\bSep\b/, 'Sept');
  return precision === 'minute' ? date.replace(' at ', ', ') : date;
}
