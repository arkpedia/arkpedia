import { useEditionHref } from '@/lib/edition/pageEdition';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';

/** Shared reading layout for site information and privacy settings. */
export default function InformationLayout({ sections, children }: { sections: { id: string; label: string }[]; children: ReactNode }) {
  const link = useEditionHref();
  const { pathname } = useRouter();
  const t = useSiteText(COMMON_TEXT);
  /* The section being read: the last one whose top has passed under the bar, or the last of all
     at the foot of the page, which a short one never reaches. None until the page is awake. */
  const ids = sections.map(section => section.id).join(' ');
  const [current, setCurrent] = useState('');
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const targets = ids.split(' ').map(id => document.getElementById(id)).filter(target => target !== null);
      const passed = targets.filter(target => target.getBoundingClientRect().top <= 112);
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
      setCurrent((atEnd ? targets.at(-1) : passed.at(-1) ?? targets[0])?.id ?? '');
    };
    const queue = () => { frame ||= requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, [ids]);
  return <main className="information-layout">
    <aside className="information-sidebar">
      <nav aria-label={t('info.nav')} className="panel information-pages">
        {[['/about', t('info.about')], ['/privacy', t('info.privacy')], ['/cookies', t('info.choices')]].map(([href, label]) => <Link prefetch={false} className="site-nav-popitem" key={href} href={link(href)} aria-current={pathname === link(href) ? 'page' : undefined}>{label}</Link>)}
      </nav>
      <nav aria-label={t('info.contents')} className="information-contents"><p className="label-tag">{t('info.contents')}</p>{sections.map(section => <a key={section.id} href={`#${section.id}`} aria-current={current === section.id ? 'location' : undefined}>{section.label}</a>)}</nav>
    </aside>
    <div className="information-content">{children}</div>
  </main>;
}
