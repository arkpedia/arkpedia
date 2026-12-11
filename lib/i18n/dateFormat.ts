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
