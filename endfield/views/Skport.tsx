import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import SkportViewer from '../components/SkportViewer';
import NewsCard from '../components/NewsCard';
import { selectedTool, skportTools } from '../lib/skport';
import { siteHref } from '../lib/siteHref';
import type { SkportProps } from '../lib/pageData';
import styles from '../components/SkportViewer.module.css';

const subscribe = () => () => {};

function Tool({ source, walkthrough }: SkportProps & { source: typeof skportTools[number] }) {
  const [embedded, setEmbedded] = useState(false);
  if (source.key !== 'builds' || embedded) return <SkportViewer source={source} />;

  // SKPORT may keep the smart guide spinning if third-party cookies are unavailable.
  // Let readers open it in their existing SKPORT session without first loading an iframe.
  return <section className={`op-section ${styles.builds}`}>
    <div>
      <h2>Smart Build Guides & Team Picks</h2>
      <p>Sign in to SKPORT to see builds for your operators, compare teams and use the Progression Calculator.</p>
      <div className={styles.actions}>
        <a className="primary" href={source.url} target="_blank" rel="noopener noreferrer">Open in SKPORT <ExternalLinkIcon /></a>
        <button type="button" className="ghost" onClick={() => setEmbedded(true)}>Try embedded</button>
      </div>
      <p className="hint">Your SKPORT login may not carry over here. On phones, SKPORT may show its app download instead.</p>
    </div>
    {walkthrough && <NewsCard post={walkthrough} compact />}
  </section>;
}

export default function Skport({ walkthrough }: SkportProps) {
  const router = useRouter();
  // The static HTML has no query. Wait for the requested tab before loading any SKPORT page.
  const ready = useSyncExternalStore(subscribe, () => router.isReady, () => false);
  const selected = selectedTool(ready ? router.query.tool : undefined);

  return <>
    <PageMeta title="SKPORT tools" path="/endfield/skport"
      description="Browse Endfield operator guides, the version calendar and wiki, or open SKPORT’s smart builds, team picks and progression calculator." />
    <PageHeader slim compact className={styles.header} eyebrow="Talos-II // Game tools" title="SKPORT tools" actions={
      <nav className={`tabs ${styles.tabs}`} aria-label="SKPORT tools">
        {skportTools.map(tool => <Link key={tool.key} className="tab" href={siteHref(tool.href)}
          shallow scroll={false} prefetch={false} aria-current={selected === tool ? 'page' : undefined}>
          {tool.label}
        </Link>)}
      </nav>
    } />
    <main id="main">
      {ready && <Tool key={selected.key} source={selected} walkthrough={walkthrough} />}
    </main>
  </>;
}
