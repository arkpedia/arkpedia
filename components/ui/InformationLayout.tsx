import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';

/** Shared reading layout for site information and privacy settings. */
export default function InformationLayout({ sections, children }: { sections: { id: string; label: string }[]; children: ReactNode }) {
  const { pathname } = useRouter();
  const t = useSiteText(COMMON_TEXT);
  const [current, setCurrent] = useState('');
  useEffect(() => {
    const targets = sections.map(({ id }) => document.getElementById(id));
    const update = () => {
      const active = targets.filter(section => section && section.getBoundingClientRect().top <= 112);
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
      setCurrent((atEnd ? targets.at(-1) : active.at(-1) ?? targets[0])?.id ?? '');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [sections]);
  return <main className="information-layout">
    <aside className="information-sidebar">
      <nav aria-label={t('info.nav')} className="panel information-pages">
        {[['/about', t('info.about')], ['/privacy', t('info.privacy')], ['/cookies', t('info.choices')]].map(([href, label]) => <Link className="site-nav-popitem" key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>{label}</Link>)}
      </nav>
      <nav aria-label={t('info.contents')} className="information-contents"><p className="label-tag">{t('info.contents')}</p>{sections.map(section => <a key={section.id} href={`#${section.id}`} aria-current={current === section.id ? 'location' : undefined}>{section.label}</a>)}</nav>
    </aside>
    <div className="information-content">{children}</div>
  </main>;
}
