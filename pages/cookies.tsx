import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { siteTablesStaticProps } from '@/lib/content/server';
import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '@/lib/settings/siteSettings';
import AutoplayMusicChoice from '@/components/music/AutoplayMusicChoice';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import InformationLayout from '@/components/ui/InformationLayout';
import InfoPopover from '@/components/ui/InfoPopover';
import { readPrivacy, savePrivacy } from '@/lib/privacy/preferences';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { PRIVACY_TEXT } from '@/components/privacy/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

/** Cookie and storage names: the same in every language. */
const SESSION_COOKIE = 'arkpedia.session_token', SECURE_PREFIX = '__Secure-', PRIVACY_KEY = 'arkpedia:privacy:v1', LOCAL_STORAGE = 'localStorage', SESSION_STORAGE = 'sessionStorage';

export default function CookiesPage() {
  const endfield = usePageEdition() === 'endfield';
  const link = useEditionHref();
  const text = useSiteText(PRIVACY_TEXT);
  const [events, setEvents] = useState(false);
  const [analytics, setAnalytics] = useState(false), [externalMedia, setExternalMedia] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState(false);
  useEffect(() => { const value = readPrivacy(); setAnalytics(value.analytics); setExternalMedia(value.externalMedia); setEvents(getSetting('eventMusic')); setReady(true); }, []);
  const save = (necessaryOnly = false) => {
    try { setSetting('eventMusic', !necessaryOnly && externalMedia && events); savePrivacy({ analytics: necessaryOnly ? false : analytics, externalMedia: necessaryOnly ? false : externalMedia }, true, true); window.location.reload(); }
    catch { setError(true); }
  };
  return <><PageMeta title={text('cookies.metaTitle')} description={text('cookies.metaDescription')} path={link('/cookies')} />
    <PageHeader eyebrow={text(endfield ? 'cookies.endfieldEyebrow' : 'cookies.eyebrow')} title={text('cookies.title')} sub={text('cookies.sub')} />
    <InformationLayout sections={[{ id: 'choices', label: text('cookies.nav.choices') }, { id: 'storage', label: text('cookies.nav.storage') }]}><section id="choices" className="information-section reading-copy"><h2 className="entity-title">{text('cookies.choices.title')}</h2>
      <p>{text('cookies.choices.intro')}</p>
      <div className="privacy-choice-list"><div className="panel privacy-choice"><label className="check"><input type="checkbox" checked={analytics} disabled={!ready} onChange={event => setAnalytics(event.target.checked)} />{text('cookies.analytics')}</label><p>{text('cookies.analyticsAbout')}</p></div>
      <div className="panel privacy-choice"><label className="check"><input type="checkbox" checked={externalMedia} disabled={!ready} onChange={event => setExternalMedia(event.target.checked)} />{text('cookies.media')}</label><p>{text('cookies.mediaAbout')}</p><AutoplayMusicChoice kind="event" checked={events} onChange={setEvents} disabled={!ready || !externalMedia} /></div></div>
      <div className="privacy-choice-actions"><button className="primary btn-sm" type="button" disabled={!ready} onClick={() => save()}>{text('cookies.save')}</button><button className="ghost btn-sm" type="button" disabled={!ready} onClick={() => save(true)}>{text('cookies.necessaryOnly')}</button><InfoPopover label={text('cookies.savingLabel')}><p>{text('cookies.saving')}</p></InfoPopover></div>{error && <p role="alert">{text('cookies.saveFailed')}</p>}
    </section><section id="storage" className="information-section reading-copy"><h2 className="entity-title">{text('cookies.storage.title')}</h2>
      <dl><dt>{text('cookies.storage.signIn')}</dt><dd>{withSlots(text('cookies.storage.signInAbout', { cookie: slot('cookie'), prefix: slot('prefix') }), { cookie: <strong>{SESSION_COOKIE}</strong>, prefix: <strong>{SECURE_PREFIX}</strong> })}</dd>
      <dt>{text('cookies.storage.browser')}</dt><dd>{withSlots(text('cookies.storage.browserAbout', { local: slot('local'), session: slot('session') }), { local: <strong>{LOCAL_STORAGE}</strong>, session: <strong>{SESSION_STORAGE}</strong> })}</dd>
      <dt>{text('cookies.storage.choice')}</dt><dd>{withSlots(text('cookies.storage.choiceAbout', { key: slot('key') }), { key: <strong>{PRIVACY_KEY}</strong> })}</dd>
      <dt>{text('cookies.storage.analytics')}</dt><dd>{text('cookies.storage.analyticsAbout')}</dd></dl>
      <p>{text('cookies.storage.clearing')}</p>
      <p>{withSlots(text('cookies.storage.more', { notice: slot('notice'), guidance: slot('guidance') }), { notice: <Link prefetch={false} href={link('/privacy')}>{text('cookies.storage.notice')}</Link>, guidance: <a href="https://europa.eu/youreurope/business/growing/digitalising/online-privacy/index_en.htm">{text('cookies.storage.guidance')}</a> })}</p>
    </section></InformationLayout></>;
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
