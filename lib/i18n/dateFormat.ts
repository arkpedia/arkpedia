/**
 * A date formatter in the reader's language: `locale` is useSiteLocale()'s (en-GB, the site's
 * day-month-year, for English). One formatter per locale and options, made on first use, so a
 * lib helper that once kept an en-GB constant can take the locale instead of fixing it.
 */
const formats = new Map<string, Intl.DateTimeFormat>();

export function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = formats.get(key);
  if (!format) formats.set(key, format = new Intl.DateTimeFormat(locale, options));
  return format;
}

/** Keep the server and the first browser render identical. Even with the same locale
 * and zone, WebKit's English short September can be "Sep" where Node uses "Sept".
 * Use the site's en-GB spelling while leaving other languages to their own locale. */
export function formatShortDate(
  instant: Date | number,
  locale: string,
  { timeZone, year = true }: { timeZone: string | undefined; year?: boolean },
): string {
  const label = dateFormat(locale, { day: 'numeric', month: 'short', year: year ? 'numeric' : undefined, timeZone }).format(instant);
  return locale === 'en-GB' ? label.replace(/\bSep\b/, 'Sept') : label;
}
