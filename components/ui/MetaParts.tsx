import { Fragment } from 'react';

/**
 * A meta line's parts, joined by dots: a date range, its qualifier, "Permanent mode". Each part is
 * an inline-block (.meta-part, styles/core/shared.css), so a phone wraps between parts rather than
 * at the hyphen in a range or in "CN-based estimate"; a part wider than the column still wraps
 * inside itself instead of overflowing. An empty part is left out.
 */
export default function MetaParts({ parts }: { parts: (string | null | undefined)[] }) {
  return parts.filter(Boolean).map((part, i, shown) => (
    <Fragment key={i}>{i > 0 && ' '}<span className="meta-part">{part}{i < shown.length - 1 ? ' ·' : ''}</span></Fragment>
  ));
}
