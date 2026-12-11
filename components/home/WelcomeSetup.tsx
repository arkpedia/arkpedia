import Link from 'next/link';
import { useSiteText } from '@/lib/i18n/useSiteText';
import LanguageSetting from '@/components/layout/LanguageSetting';
import ServerSetting from '@/components/layout/ServerSetting';
import { finishWelcome as finish } from '@/lib/onboarding/welcome';
import { HOME_TEXT } from './strings';

/** The three ways in a first visit can take, each a page that is useful at once. */
const WAYS = [
  { key: 'live', href: '/schedule' },
  { key: 'plan', href: '/pull-planner' },
  { key: 'account', href: '/account' },
] as const;

/**
 * The first visit's setup, in place at the top of the home page: the server the site's dates
 * follow and the site's language (the same controls Settings holds), then three ways in for a
 * new reader, each said in words a brand-new player can follow.
 *
 * It is in the server page every time and drawn only while <html data-first-visit> is set, which
 * the boot script decides before the first paint: so it never appears after the page has drawn
 * and pushes the events down, and a returning reader's page carries no gap. Nothing plays when it
 * shows. Done, a way in, or the tour ends it for good; the tour stays in the About menu.
 */
export default function WelcomeSetup() {
  const t = useSiteText(HOME_TEXT);
  return <section className="front-panel front-home-panel front-welcome" aria-labelledby="front-welcome-title">
    <div className="front-panel-head">
      <h2 className="section-title" id="front-welcome-title">{t('welcome.title')}</h2>
    </div>
    <p className="front-welcome-lead">{t('welcome.lead')}</p>
    <div className="front-welcome-settings">
      <div>
        <ServerSetting />
        <p className="hint front-welcome-server-hint">{t('welcome.serverHint')}</p>
      </div>
      <div><LanguageSetting /></div>
    </div>
    <ul className="front-welcome-ways">
      {WAYS.map(way => <li key={way.key}>
        <Link prefetch={false} className="directory-card lift front-welcome-way" href={way.href} onClick={finish}>
          <h3 className="entity-title entity-title-sm">{t(`welcome.${way.key}.title`)}</h3>
          <p>{t(`welcome.${way.key}.body`)}</p>
          <span className="front-welcome-go">{t(`welcome.${way.key}.go`)} <span aria-hidden="true">→</span></span>
        </Link>
      </li>)}
    </ul>
    <div className="front-welcome-actions">
      <Link prefetch={false} className="ghost btn-sm" href="/intro" onClick={finish}>{t('welcome.tour')}</Link>
      <button type="button" className="primary btn-sm" onClick={finish}>{t('welcome.done')}</button>
    </div>
  </section>;
}
