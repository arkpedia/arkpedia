import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { useEffect, useRef, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import SponsoredSlot, { useSponsorCampaign } from '@/components/ui/SponsoredSlot';
import { withContentPage } from '@/lib/content/server';
import { useReleaseTable } from '@/lib/content/context';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import LocalTime from '@/components/ui/LocalTime';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { SUPPORT_TEXT } from '@/components/privacy/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { validSupporterSnapshot, type SupporterList, type SupporterSnapshot } from '@/lib/patreon/supporters';

/** The owner's handle: the same in every language. */
const HANDLE = '@kukkikaze';

export default function SupportPage() {
  const endfield = usePageEdition() === 'endfield';
  const link = useEditionHref();
  const text = useSiteText(SUPPORT_TEXT);
  const fallbackSupporters = useReleaseTable<SupporterList>('patreon-supporters');
  const tierRecord = useRecordEditorialText('record-support');
  const tierName = (tier: { id: string | number; name: string }) => tierRecord(String(tier.id), 'name', tier.name);
  const [supporterStatus, setSupporterStatus] = useState<'loading' | 'ready' | 'fallback' | 'pending' | 'error'>('loading');
  const [supporterSnapshot, setSupporterSnapshot] = useState<SupporterSnapshot | null>(null);
  const [supporterAttempt, setSupporterAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false, polls = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setSupporterStatus('loading');
    async function load() {
      try {
        const response = await fetch('/api/patreon-supporters', { signal: controller.signal });
        if (cancelled) return;
        if (response.status === 204) { setSupporterStatus('fallback'); return; }
        if (response.status === 202) {
          if (polls++ < 10) timer = setTimeout(() => { void load(); }, 3000);
          else setSupporterStatus('pending');
          return;
        }
        if (!response.ok) throw Error('Supporters unavailable');
        const result: unknown = await response.json();
        if (!validSupporterSnapshot(result)) throw Error('Invalid supporter list');
        if (!cancelled) { setSupporterSnapshot(result); setSupporterStatus('ready'); }
      } catch { if (!cancelled) setSupporterStatus('error'); }
    }
    void load();
    return () => { cancelled = true; controller.abort(); if (timer) clearTimeout(timer); };
  }, [supporterAttempt]);
  const patreonSupporters = supporterStatus === 'ready' ? supporterSnapshot : supporterStatus === 'fallback' ? fallbackSupporters : null;
  const [showJoinModal, setShowJoinModal] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const joinButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!showJoinModal) return;
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [showJoinModal]);

  return (
    <>
      <PageMeta title={text('metaTitle')} description={text('metaDescription')} path={link('/support')} />

      <PageHeader eyebrow={text(endfield ? 'endfieldEyebrow' : 'eyebrow')} title={text('title')} />

      <main>
        <section className="op-section">
          <p className="support-intro">{text('intro')}</p>

          <div className="support-options-row">
            <div className="panel support-option">
              <h3>{text('free.title')}</h3>
              <p className="support-copy">{text('free.copy')}</p>
              <div className="support-social-row">
                <a href="https://discord.gg/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn support-social-link" title={text('social.discord')}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="26" height="26">
                    <rect x="4" y="6" width="16" height="12" rx="5" />
                    <circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none" />
                    <circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none" />
                  </svg>
                  <span>{text('social.discord')}</span>
                </a>
                <a href="https://youtube.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn support-social-link" title={text('social.youtube')}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="26" height="26">
                    <rect x="3" y="6" width="18" height="12" rx="4" />
                    <path d="M10 9.5 L15 12 L10 14.5 Z" fill="currentColor" stroke="none" />
                  </svg>
                  <span>{text('social.youtube')}</span>
                </a>
                <a href="https://twitch.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn support-social-link" title={text('social.twitch')}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="26" height="26">
                    <path d="M5 3 L4 7 V19 H8 V21 L11 19 H15 L20 14 V3 Z" />
                    <path d="M13 7 V12 M17 7 V12" strokeLinecap="round" />
                  </svg>
                  <span>{text('social.twitch')}</span>
                </a>
              </div>
            </div>

            <div className="panel support-option">
              <h3>{text('labour.title')} <span aria-hidden="true">😈</span></h3>
              <p className="support-copy">{text('labour.copy')}</p>
              <div className="support-social-row">
                <a href="https://docs.google.com/forms/d/e/1FAIpQLScZFB0C0ZlejjrDqrLCm1_I9w4D4F_kmhOtNQJlQ7hIriVIRg/viewform?usp=sharing&ouid=112457249459874066057" target="_blank" rel="noopener noreferrer" className="btn support-social-link" title={text('labour.form')}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="26" height="26">
                    <rect x="5" y="3" width="14" height="18" rx="2" />
                    <path d="M8 8 H16 M8 12 H16 M8 16 H13" strokeLinecap="round" />
                  </svg>
                  <span>{text('labour.form')}</span>
                </a>
                <button ref={joinButtonRef} type="button" className="btn support-social-link" title={text('labour.join')} onClick={() => setShowJoinModal(true)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="26" height="26">
                    <circle cx="8.5" cy="8" r="3" />
                    <path d="M2.5 20 C2.5 15.5 5 13.5 8.5 13.5 C11.5 13.5 13.7 15 14.3 18" strokeLinecap="round" />
                    <circle cx="16" cy="9" r="2.4" />
                    <path d="M15 13.8 C18.3 14.2 20 16 20 19.5" strokeLinecap="round" />
                  </svg>
                  <span>{text('labour.join')}</span>
                </button>
              </div>
            </div>

            <div className="panel support-option">
              <h3>{text('expenses.title')} <span aria-hidden="true">🥲</span></h3>
              <p className="support-copy">{text('expenses.copy')}</p>
              <div className="support-social-row">
                <a href="https://patreon.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn support-social-link" title={text('social.patreon')}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="26" height="26">
                    <circle cx="14" cy="10" r="6" />
                    <rect x="4" y="4" width="3" height="16" fill="currentColor" stroke="none" />
                  </svg>
                  <span>{text('social.patreon')}</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="op-section">
          <h2>{text('supporters.title')}</h2>
          {supporterStatus === 'loading' && <p className="hint" role="status">{text('supporters.loading')}</p>}
          {supporterStatus === 'ready' && supporterSnapshot && <p className="hint">{withSlots(text('supporters.updated', { time: slot('time') }), { time: <LocalTime iso={supporterSnapshot.updatedAt} precision="minute" /> })}</p>}
          {(supporterStatus === 'error' || supporterStatus === 'pending') && <div><p className="hint" role="status">{supporterStatus === 'pending' ? text('supporters.pending') : text('supporters.unavailable')}</p><button type="button" className="btn" onClick={() => setSupporterAttempt(value => value + 1)}>{text('supporters.retry')}</button></div>}
          {patreonSupporters && (patreonSupporters['supporter-tier'].some(tier => tier.supporters.length) ? <>
          <div className="panel supporters-tiers">
            {patreonSupporters['supporter-tier'].filter(tier => tier.supporters.length > 0).map(tier => (
              <div key={tier.id} className="supporter-tier">
                <h3 lang={tierName(tier).lang}>{tierName(tier).text}</h3>
                <ul className="supporter-list">
                  {tier.supporters.map(supporter => <li key={supporter}>{supporter}</li>)}
                </ul>
              </div>
            ))}
          </div>
          </> : <p className="hint">{text('supporters.none')}</p>)}
        </section>
        <SponsorSection />
      </main>

      <dialog
        ref={dialogRef}
        className="modal-box support-dialog"
        aria-labelledby="join-team-title"
        onClose={() => { setShowJoinModal(false); joinButtonRef.current?.focus({ preventScroll: true }); }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
            setShowJoinModal(false);
          }
        }}
      >
        <h2 id="join-team-title">{text('join.title')}</h2>
        <p>{withSlots(text('join.body', { handle: slot('handle') }), { handle: <strong>{HANDLE}</strong> })}</p>
        <div className="modal-actions">
          <button type="button" className="primary" onClick={() => setShowJoinModal(false)}>
            {text('join.ok')}
          </button>
        </div>
      </dialog>
    </>
  );
}

/* The section and its heading exist only while a campaign does, like the slot itself. */
function SponsorSection() {
  const text = useSiteText(SUPPORT_TEXT);
  if (!useSponsorCampaign('support')) return null;
  return (
    <section className="op-section">
      <h2>{text('sponsor.heading')}</h2>
      <p className="support-copy">{text('sponsor.copy')}</p>
      <SponsoredSlot placement="support" />
    </section>
  );
}

export const getStaticProps = withContentPage('/support', async () => ({ props: {} }), {
  bundledWhenUnpublished: true,
  tables: { 'patreon-supporters': async () => (await import('@/data/patreon-supporters.json')).default },
});
