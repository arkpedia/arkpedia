import { EDITION_HOME } from '@/lib/edition/editions';
import { siteHref } from './siteHref';

// Menu items use the edition's own addresses. The shared footer takes resolved links.
const about = { href: '/about', sharedIcon: 'about' as const, label: 'About Arkpedia Endfield' };
const credits = { href: '/credits', sharedIcon: 'credits' as const, label: 'Credits' };
const privacy = { href: '/privacy', sharedIcon: 'privacy' as const, label: 'Privacy notice' };
const cookies = { href: '/cookies', sharedIcon: 'cookies' as const, label: 'Cookies & privacy choices' };
const arknights = { href: EDITION_HOME.arknights, label: 'Arknights on Arkpedia', sharedIcon: 'world' as const, other: true as const };

export const aboutItems = [
  about, { href: '/whats-new', sharedIcon: 'changelog' as const, label: "What's new" },
  credits, { href: '/support', sharedIcon: 'support' as const, label: 'Support' }, privacy, cookies, arknights,
];

export const footerLinks = [about, credits, privacy, cookies, arknights].map(item => {
  const href = item === arknights ? item.href : siteHref(item.href);
  return { href, label: item.label, external: href.startsWith('https://') };
});
