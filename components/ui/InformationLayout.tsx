import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';

/** Shared reading layout for site information and privacy settings. */
export default function InformationLayout({ sections, children }: { sections: { id: string; label: string }[]; children: ReactNode }) {
  const { pathname } = useRouter();
  const t = useSiteText(COMMON_TEXT);
  return <main className="information-layout">
    <aside className="information-sidebar">
      <nav aria-label={t('info.nav')} className="panel information-pages">
        {[['/about', t('info.about')], ['/privacy', t('info.privacy')], ['/cookies', t('info.choices')]].map(([href, label]) => <Link prefetch={false} className="site-nav-popitem" key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>{label}</Link>)}
      </nav>
      <nav aria-label={t('info.contents')} className="information-contents"><p className="label-tag">{t('info.contents')}</p>{sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.label}</a>)}</nav>
    </aside>
    <div className="information-content">{children}</div>
  </main>;
}
