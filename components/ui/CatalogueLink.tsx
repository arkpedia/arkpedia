import Router from 'next/router';
import type { MouseEvent, ReactNode } from 'react';

/**
 * Next's Pages Router prefetches on hover and touch even with prefetch={false}.
 * Sweeping a dense grid or scrolling a phone would fetch a detail record for
 * every card touched. Open the selected record in place and keep native links
 * for modified clicks, copying, and navigation before hydration.
 */
export default function CatalogueLink({ href, children, className, title }: {
  href: string; children: ReactNode; className?: string; title?: string;
}) {
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!href.startsWith('/') || href.startsWith('//')) return;
    event.preventDefault();
    void Router.push(href);
  }
  return <a href={href} title={title} className={className} onClick={open}>{children}</a>;
}
