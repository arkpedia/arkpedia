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
  // Even with the same locale and zone, WebKit can use "Sep" where Node uses
  // "Sept". Keep English text and tooltip attributes identical at hydration.
  const label = format.format(instant);
  return locale === 'en-GB' ? label.replace(/\bSep\b/, 'Sept') : label;
}
