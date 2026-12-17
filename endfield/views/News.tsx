import { useState } from 'react';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import NewsCard, { NewsSource } from '../components/NewsCard';
import { categories, filterNews } from '../lib/news';
import { useLiveNews } from '../lib/live';
import type { NewsProps } from '../lib/pageData';
import styles from '../components/News.module.css';

const defaults = { category: 'all', q: '' };
const tabs = Object.entries({ all: 'All', ...categories }).map(([value, label]) => ({ value, label }));
const batch = 12;

export default function News({ posts: built }: NewsProps) {
  const posts = useLiveNews(built);
  const [filters, update] = useQueryRecord(defaults);
  const hold = useSwitchHold('news');
  const [shown, setShown] = useState(batch);
  const category = tabs.some(tab => tab.value === filters.category) ? filters.category : 'all';
  const matches = filterNews(posts, category, filters.q);
  /* The cards a category switch or the next batch brings rise in (.rise-in, the site's batch
     entrance, in styles/core/motion.css), never a card that was already on screen, which keeps
     its place in the page. A batch that follows a switch keeps the switch's cards marked, so
     ones still rising are not cut short. Typing a search and the first paint bring nothing in. */
  const [rise, setRise] = useState<{ kept: Set<string> } | null>(null);
  const onScreen = () => new Set(matches.slice(0, shown).map(post => post.id));
  function change(patch: Partial<typeof defaults>, rises = false) {
    const results = hold.ref.current;
    if (results && results.getBoundingClientRect().top < 0) results.scrollIntoView({ block: 'start', behavior: 'instant' });
    hold.capture();
    setRise(rises ? { kept: onScreen() } : null);
    setShown(batch);
    update(patch);
  }
  function more() {
    // Kept: what is on screen now, less the cards a switch marked, so those finish rising and a
    // card the batch mounts fresh rises even if it was on screen before the switch.
    setRise({ kept: new Set([...onScreen()].filter(id => !rise || rise.kept.has(id))) });
    setShown(n => n + batch);
  }
  return <>
    <PageMeta title="News" path="/endfield/news"
      description="Official Arknights: Endfield announcements, notices and events, searchable by category." />
    <PageHeader slim title="News" eyebrow="Endfield // Announcements"
      stickyActions actions={posts.length ? <div className={styles.toolbar} role="search" aria-label="News">
        <Tabs label="News category" id="news" options={tabs} value={category} onChange={category => change({ category }, true)} />
        <SearchInput label="Search news" placeholder="Search" className={styles.search}
          value={filters.q} onChange={q => change({ q })} />
        <NewsSource />
      </div> : undefined} />
    <main id="main">
      {!posts.length ? <div className="waiting-box">
        <p>Read announcements and event notices on the official Endfield site.</p>
        <NewsSource />
      </div> : <div ref={hold.ref} style={hold.style} {...tabPanelProps('news', category)}>
        <span className="visually-hidden" role="status">{matches.length} matching posts</span>
        {!matches.length ? <div className="waiting-box">
          <h2>No matching news</h2>
          <button className="ghost" type="button" onClick={() => change(defaults)}>Clear search and filters</button>
        </div> : <div className={styles.grid}>
          {matches.slice(0, shown).map(post => <NewsCard key={post.id} post={post}
            className={rise && !rise.kept.has(post.id) ? 'rise-in' : undefined} />)}
        </div>}
        <LoadOnScroll shown={shown} total={matches.length} onMore={more} />
      </div>}
    </main>
  </>;
}
