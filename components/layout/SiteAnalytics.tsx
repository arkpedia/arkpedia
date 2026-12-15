import { usePrivacyChoice } from '@/lib/privacy/preferences';
import Script from 'next/script';
import webAnalytics from '@/config/web-analytics.json';

/** Cloudflare Web Analytics on the Worker build, after the reader allows analytics;
 *  staging is disabled by next.config.js. Other builds load nothing. */
export default function SiteAnalytics() {
  const allowed = usePrivacyChoice('analytics');
  if (!allowed || process.env.ARKPEDIA_WORKER !== '1') return null;
  return <Script
    id="arkpedia-cloudflare-analytics"
    type="module"
    src="https://static.cloudflareinsights.com/beacon.min.js"
    strategy="afterInteractive"
    data-cf-beacon={JSON.stringify({ token: webAnalytics.cloudflareToken, spa: true })}
  />;
}
