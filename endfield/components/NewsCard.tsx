import { useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { artAt } from '../lib/calendar';
import { categories, newsDate, newsSource, type NewsPost } from '../lib/news';
import GameIcon from './GameIcon';
import styles from './News.module.css';

export function NewsSource() {
  return <a className="ghost" href={newsSource} target="_blank" rel="noopener noreferrer">
    Official news <ExternalLinkIcon /><span className="visually-hidden"> (opens in a new tab)</span>
  </a>;
}

export default function NewsCard({ post, compact = false, className }: { post: NewsPost; compact?: boolean; className?: string }) {
  const [failed, setFailed] = useState(false);
  return <a href={post.url} target="_blank" rel="noopener noreferrer"
    data-ef-rule={compact ? '' : undefined}
    className={`${styles.card} ${compact ? styles.compact : 'card lift'}${className ? ` ${className}` : ''}`}>
    <span className={styles.cover} data-ef-rule={compact ? undefined : ''} aria-hidden="true">
      {!failed && post.cover ? <ContentImg alreadyPinned src={artAt(post.cover, 640)} width={640} height={360} alt=""
        data-ef-zoom={compact ? undefined : ''}
        ref={image => { if (image?.complete && !image.naturalWidth) setFailed(true); }}
        onError={() => setFailed(true)} /> : <GameIcon kind="nav" value="news" />}
    </span>
    <span className={styles.copy}>
      <span className={styles.meta}>
        <span>{categories[post.category]}</span>
        <time dateTime={post.date}>{newsDate(post.date)}</time>
        <ExternalLinkIcon />
      </span>
      <span className={styles.headline} data-ef-rule-ink="">{post.title.split(/(\|)/).map((part, i) => part === '|' ? <span key={i} className={styles.bar}>|</span> : part)}</span>
      <span className="visually-hidden"> (opens the official Endfield site in a new tab)</span>
    </span>
  </a>;
}
