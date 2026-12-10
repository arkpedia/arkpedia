import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import { useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import { CHANGELOG, type ChangelogEntry, type ChangeItem } from '@/lib/changelog/entries';
import { markChangelogSeen } from '@/lib/changelog/seen';
import { formatInstant } from '@/components/ui/LocalTime';
import { groupChangelogDays } from '@/lib/changelog/group';
import { canonicalPublicHref } from '@/lib/nav/publicRoutes';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import type { SiteUpdate } from '@/lib/site-updates/types';
import SiteUpdateText from '@/components/site-updates/SiteUpdateText';
import { SITE_UPDATES_TEXT } from '@/components/site-updates/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

/* What's new on the site, newest first (lib/changelog/entries.ts): each day's Added /
   Changed / Fixed as short bold titles to skim, each with one quieter line, the title linking to
   the page it is about. Opening it clears the dot on the nav's What's new. */

const KINDS = ['added', 'changed', 'fixed'] as const;

function Item({ item }: { item: ChangeItem }) {
  return (
    <li>
      {item.href
        ? <Link prefetch={false} href={canonicalPublicHref(item.href)} className="changelog-item-title">{item.title}<span className="changelog-go" aria-hidden="true"> →</span></Link>
        : <span className="changelog-item-title">{item.title}</span>}
      {item.detail && <span className="changelog-item-detail reading-copy"><SiteUpdateText text={item.detail} /></span>}
    </li>
  );
}

export default function ChangelogPage() {
  // UTC on the server and first client render, then group and label in the same local zone.
  const t = useSiteText(SITE_UPDATES_TEXT);
  const [timeZone, setTimeZone] = useState('UTC');
  const [updates, setUpdates] = useState<SiteUpdate[]>([]);
  const discovery = usePageDiscovery();
  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    markChangelogSeen();
    const controller = new AbortController();
    void fetch('/api/site-updates', { signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const published: unknown = await response.json();
      if (!controller.signal.aborted && Array.isArray(published)) setUpdates(published);
    }).catch(() => { /* The built-in changelog stays available. */ });
    return () => controller.abort();
  }, []);
  const days = useMemo(() => {
    function isListed(item: ChangeItem) {
      return !item.href || pageIsDisclosed(item.href, discovery);
    }
    const entries = CHANGELOG.map(entry => ({
      ...entry,
      added: entry.added?.filter(isListed),
      changed: entry.changed?.filter(isListed),
      fixed: entry.fixed?.filter(isListed),
    })).filter(entry => entry.added?.length || entry.changed?.length || entry.fixed?.length);
    const announcements = updates.map((update): ChangelogEntry => ({
      at: new Date(update.publishedAt).toISOString(),
      changed: [{ title: update.title, detail: update.body }],
    }));
    return groupChangelogDays([...entries, ...announcements], timeZone);
  }, [discovery, timeZone, updates]);
  return (
    <>
      <PageMeta title={t('page.title')} description={t('page.description')} path="/changelog" />
      <PageHeader eyebrow={t('page.eyebrow')} title={t('page.heading')}
        sub={t('page.sub')} />
      <main>
        {days.map((entry) => (
          <section key={entry.day} className="op-section changelog-entry" aria-labelledby={`changes-${entry.day}`}>
            {/* When it reached the site, in the reader's own time zone. */}
            <h2 id={`changes-${entry.day}`}><time dateTime={entry.at} title={formatInstant(entry.at, 'minute', timeZone)}>{formatInstant(entry.at, 'day', timeZone)}</time>{entry.title && <span className="hint changelog-title">{entry.title}</span>}</h2>
            <div className="changelog-groups">
            {KINDS.map((kind) => entry[kind]?.length ? (
              <div key={kind} className={`changelog-group is-${kind}`}>
                <h3>{t(`kind.${kind}`)}</h3>
                <ul>{entry[kind]!.map((item, index) => <Item key={`${item.title}-${index}`} item={item} />)}</ul>
              </div>
            ) : null)}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
