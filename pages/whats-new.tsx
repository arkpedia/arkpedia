import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import { useContext, useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import type { ChangelogEntry, ChangeItem } from '@/lib/changelog/entries';
import { CHANGELOG_KINDS, localizedChangelog } from '@/lib/changelog/strings';
import { markChangelogSeen } from '@/lib/changelog/seen';
import { formatInstant } from '@/components/ui/LocalTime';
import { groupChangelogDays } from '@/lib/changelog/group';
import { canonicalPublicHref } from '@/lib/nav/publicRoutes';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { appliesToEdition, type SiteUpdate } from '@/lib/site-updates/types';
import SiteUpdateText from '@/components/site-updates/SiteUpdateText';
import { SITE_UPDATES_TEXT } from '@/components/site-updates/strings';
import { SiteTextContext, useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { announcementQuery, isAnnouncementLanguage, registerAnnouncement } from '@/lib/site-updates/translations';
import { publicFeedOptions } from '@/lib/edition/liveApi';

/* What's new on the site, newest first (lib/changelog/entries.ts): each day's Added /
   Changed / Fixed as short bold titles to skim, each with one quieter line, the title linking to
   the page it is about. Opening it clears the dot on the nav's What's new. */

function Item({ item }: { item: ChangeItem }) {
  return (
    <li>
      {item.href
        ? <Link prefetch={false} href={item.href} className="changelog-item-title" lang={item.titleLang}>{item.title}<span className="changelog-go" aria-hidden="true"> →</span></Link>
        : <span className="changelog-item-title" lang={item.titleLang}>{item.title}</span>}
      {item.detail && <span className="changelog-item-detail reading-copy" lang={item.detailLang}><SiteUpdateText text={item.detail} /></span>}
    </li>
  );
}

export default function ChangelogPage() {
  const edition = usePageEdition();
  const endfield = edition === 'endfield';
  const link = useEditionHref();
  // UTC on the server and first client render, then group and label in the same local zone.
  const t = useSiteText(SITE_UPDATES_TEXT);
  const locale = useSiteLocale();
  const [timeZone, setTimeZone] = useState('UTC');
  const { lang, preview, pack, index, version } = useContext(SiteTextContext);
  const query = announcementQuery(edition, lang, preview);
  const [updates, setUpdates] = useState<{ query: string; rows: SiteUpdate[] } | null>(null);
  const discovery = usePageDiscovery();
  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    markChangelogSeen(edition);
  }, [edition]);
  useEffect(() => {
    const controller = new AbortController();
    const options = publicFeedOptions(controller.signal, preview || isAnnouncementLanguage(lang));
    const response = query ? fetch(`/api/site-updates?${query}`, options) : fetch('/api/site-updates', options);
    void response.then(async response => {
      if (!response.ok) return;
      const published: unknown = await response.json();
      if (!controller.signal.aborted && Array.isArray(published)) setUpdates({ query, rows: published.filter(row => appliesToEdition(row.edition, edition)) });
    }).catch(() => { /* The built-in changelog stays available. */ });
    return () => controller.abort();
  }, [edition, query, version, preview, lang]);
  const days = useMemo(() => {
    function listed(items?: ChangeItem[]) {
      return items?.flatMap(item => {
        if (!item.href) return [item];
        const href = link(canonicalPublicHref(item.href));
        return pageIsDisclosed(href, discovery) ? [{ ...item, href }] : [];
      });
    }
    if (updates?.query === query) for (const entry of updates.rows) registerAnnouncement(index, entry);
    const entries = localizedChangelog(edition, lang, pack, index).map(entry => ({
      ...entry,
      added: listed(entry.added),
      changed: listed(entry.changed),
      fixed: listed(entry.fixed),
    })).filter(entry => entry.added?.length || entry.changed?.length || entry.fixed?.length);
    const announcements = (updates?.query === query ? updates.rows : []).map((update): ChangelogEntry => ({
      at: new Date(update.publishedAt).toISOString(),
      changed: [{ title: update.title, detail: update.body, titleLang: update.titleLang, detailLang: update.bodyLang }],
    }));
    return groupChangelogDays([...entries, ...announcements], timeZone);
  }, [discovery, edition, link, lang, pack, query, timeZone, updates, index]);
  return (
    <>
      <PageMeta title={t('page.title')} description={t(endfield ? 'page.endfieldDescription' : 'page.description')} path={link('/whats-new')} />
      <PageHeader eyebrow={t(endfield ? 'page.endfieldEyebrow' : 'page.eyebrow')} title={t('page.heading')}
        sub={t(endfield ? 'page.endfieldSub' : 'page.sub')} />
      <main>
        {days.map((entry) => (
          <section key={entry.day} className="op-section changelog-entry" aria-labelledby={`changes-${entry.day}`}>
            {/* When it reached the site, in the reader's own time zone. */}
            <h2 id={`changes-${entry.day}`}><time dateTime={entry.at} title={formatInstant(entry.at, 'minute', locale, timeZone)}>{formatInstant(entry.at, 'day', locale, timeZone)}</time>{entry.title && <span className="hint changelog-title" lang={entry.titleLang}>{entry.title}</span>}</h2>
            <div className="changelog-groups">
            {CHANGELOG_KINDS.map((kind) => entry[kind]?.length ? (
              <div key={kind} className={`changelog-group is-${kind}`}>
                <div className="changelog-group-head">
                  <h3>{t(`kind.${kind}`)}</h3>
                  <span className="changelog-group-count">{entry[kind]!.length}</span>
                </div>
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
