import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import { useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { CHANGELOG, type ChangelogEntry, type ChangeItem } from '@/lib/changelog/entries';
import { markChangelogSeen } from '@/lib/changelog/seen';
import { formatInstant } from '@/components/ui/LocalTime';
import { groupChangelogDays } from '@/lib/changelog/group';
import { canonicalPublicHref } from '@/lib/nav/publicRoutes';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import type { SiteUpdate } from '@/lib/site-updates/types';
import SiteUpdateText from '@/components/site-updates/SiteUpdateText';

/* What's new on the site, newest first (lib/changelog/entries.ts): each day's Added /
   Changed / Fixed as short bold titles to skim, each with one quieter line, the title linking to
   the page it is about. Opening it clears the dot on the nav's What's new. */

const KINDS = [['added', 'Added'], ['changed', 'Changed'], ['fixed', 'Fixed']] as const;
type KindFilter = 'all' | (typeof KINDS)[number][0];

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

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function ChangelogPage() {
  // UTC on the server and first client render, then group and label in the same local zone.
  const [timeZone, setTimeZone] = useState('UTC');
  const [updates, setUpdates] = useState<SiteUpdate[]>([]);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const discovery = usePageDiscovery();
  const hold = useSwitchHold('changelog');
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
  const allDays = useMemo(() => {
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

  const days = useMemo(() => {
    if (kindFilter === 'all') return allDays;
    return allDays
      .map(day => ({
        ...day,
        added: kindFilter === 'added' ? day.added : undefined,
        changed: kindFilter === 'changed' ? day.changed : undefined,
        fixed: kindFilter === 'fixed' ? day.fixed : undefined,
      }))
      .filter(day => day.added?.length || day.changed?.length || day.fixed?.length);
  }, [allDays, kindFilter]);

  const totalItems = useMemo(
    () => days.reduce((sum, day) => sum + (day.added?.length ?? 0) + (day.changed?.length ?? 0) + (day.fixed?.length ?? 0), 0),
    [days],
  );

  const changeFilter = (next: KindFilter) => {
    hold.capture();
    setKindFilter(next);
  };

  return (
    <>
      <PageMeta title="What's new" description="What changed on Arkpedia, release by release." path="/changelog" />
      <PageHeader eyebrow="Rhodes Island // What's new" title="What's new"
        sub="What was added, changed and fixed on Arkpedia, newest first." />
      <main>
        <div ref={hold.ref} style={hold.style}>
          <div className="changelog-toolbar">
            <SegmentedControl
              label="Filter updates by type"
              value={kindFilter}
              onChange={changeFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'added', label: 'Added' },
                { value: 'changed', label: 'Changed' },
                { value: 'fixed', label: 'Fixed' },
              ]}
            />
            <p className="hint changelog-summary" aria-live="polite">
              {plural(days.length, 'release day')} · {plural(totalItems, 'update')}
            </p>
          </div>
          {days.map((entry) => {
            const counts = KINDS
              .map(([kind, label]) => (entry[kind]?.length ? `${entry[kind]!.length} ${label.toLowerCase()}` : null))
              .filter((part): part is string => !!part);
            return (
              <section key={entry.day} className="op-section changelog-entry" aria-labelledby={`changes-${entry.day}`}>
                {/* When it reached the site, in the reader's own time zone. */}
                <div className="changelog-date-rail">
                  <h2 id={`changes-${entry.day}`}>
                    <time dateTime={entry.at} title={formatInstant(entry.at, 'minute', timeZone)}>{formatInstant(entry.at, 'day', timeZone)}</time>
                    {entry.title && <span className="hint changelog-title">{entry.title}</span>}
                  </h2>
                  {counts.length > 0 && <p className="changelog-day-counts">{counts.join(' · ')}</p>}
                </div>
                <div className="changelog-groups">
                  {KINDS.map(([kind, label]) => entry[kind]?.length ? (
                    <div key={kind} className={`changelog-group is-${kind}`}>
                      <div className="changelog-group-head">
                        <h3>{label}</h3>
                        <span className="changelog-group-count">{entry[kind]!.length}</span>
                      </div>
                      <ul>{entry[kind]!.map((item, index) => <Item key={`${item.title}-${index}`} item={item} />)}</ul>
                    </div>
                  ) : null)}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </>
  );
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
