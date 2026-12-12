import { useEffect, useRef, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import XButton from '@/components/ui/XButton';
import SponsoredSlot, { useSponsorCampaign } from '@/components/ui/SponsoredSlot';
import { withContentPage } from '@/lib/content/server';
import { useReleaseTable } from '@/lib/content/context';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import LocalTime from '@/components/ui/LocalTime';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { SUPPORT_TEXT } from '@/components/privacy/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { validSupporterSnapshot, type SupporterList, type SupporterSnapshot } from '@/lib/patreon/supporters';
import styles from '@/styles/support/support.module.css';

/** The owner's handle: the same in every language. */
const HANDLE = '@kukkikaze';

export default function SupportPage() {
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
  const activeTiers = patreonSupporters ? patreonSupporters['supporter-tier'].filter(tier => tier.supporters.length > 0) : [];
  const totalSupporters = activeTiers.reduce((sum, tier) => sum + tier.supporters.length, 0);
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
      <PageMeta title={text('metaTitle')} description={text('metaDescription')} path="/support" />

      <PageHeader
        title={text('title')}
        sub={text('metaDescription')}
      />

      <main>
        <section className="op-section" aria-labelledby="support-options-heading">
          {/* The three option panels are h3s under this: without it the outline went h1 -> h3.
              Hidden because the intro sentence above the panels already says it on screen. */}
          <h2 id="support-options-heading" className="visually-hidden">{text('options.heading')}</h2>
          <div className={styles.introBar}>
            <p className={styles.introText}>{text('intro')}</p>
            <span className={styles.introMeta}>{text('channels', { count: 3 })}</span>
          </div>

          <div className={styles.optionsGrid}>
            <div className={`panel support-option ${styles.optionPanel}`}>
              <h3>{text('free.title')}</h3>
              <span className={styles.optionBadge}>{text('badge.free')}</span>
              <p className={styles.optionCopy}>{text('free.copy')}</p>
              <div className={styles.optionActions}>
                <a href="https://discord.gg/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title={text('social.discord')}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <rect x="4" y="6" width="16" height="12" rx="5" />
                    <circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none" />
                    <circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none" />
                  </svg>
                  <span>{text('social.discord')} ↗</span>
                </a>
                <a href="https://youtube.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title={text('social.youtube')}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <rect x="3" y="6" width="18" height="12" rx="4" />
                    <path d="M10 9.5 L15 12 L10 14.5 Z" fill="currentColor" stroke="none" />
                  </svg>
                  <span>{text('social.youtube')} ↗</span>
                </a>
                <a href="https://twitch.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title={text('social.twitch')}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <path d="M5 3 L4 7 V19 H8 V21 L11 19 H15 L20 14 V3 Z" />
                    <path d="M13 7 V12 M17 7 V12" strokeLinecap="round" />
                  </svg>
                  <span>{text('social.twitch')} ↗</span>
                </a>
              </div>
            </div>

            <div className={`panel support-option ${styles.optionPanel}`}>
              <h3>{text('labour.title')} <span aria-hidden="true">😈</span></h3>
              <span className={styles.optionBadge}>{text('badge.volunteer')}</span>
              <p className={styles.optionCopy}>{text('labour.copy')}</p>
              <div className={styles.optionActions}>
                <a href="https://docs.google.com/forms/d/e/1FAIpQLScZFB0C0ZlejjrDqrLCm1_I9w4D4F_kmhOtNQJlQ7hIriVIRg/viewform?usp=sharing&ouid=112457249459874066057" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title={text('labour.form')}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <rect x="5" y="3" width="14" height="18" rx="2" />
                    <path d="M8 8 H16 M8 12 H16 M8 16 H13" strokeLinecap="round" />
                  </svg>
                  <span>{text('labour.form')} ↗</span>
                </a>
                <button ref={joinButtonRef} type="button" className="btn btn-sm support-social-link" title={text('labour.join')} onClick={() => setShowJoinModal(true)}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <circle cx="8.5" cy="8" r="3" />
                    <path d="M2.5 20 C2.5 15.5 5 13.5 8.5 13.5 C11.5 13.5 13.7 15 14.3 18" strokeLinecap="round" />
                    <circle cx="16" cy="9" r="2.4" />
                    <path d="M15 13.8 C18.3 14.2 20 16 20 19.5" strokeLinecap="round" />
                  </svg>
                  <span>{text('labour.join')}</span>
                </button>
              </div>
            </div>

            <div className={`panel support-option ${styles.optionPanel}`}>
              <h3>{text('expenses.title')} <span aria-hidden="true">🥲</span></h3>
              <span className={styles.optionBadge}>{text('social.patreon')}</span>
              <p className={styles.optionCopy}>{text('expenses.copy')}</p>
              <div className={styles.optionActions}>
                <a href="https://patreon.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title={text('social.patreon')}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <circle cx="14" cy="10" r="6" />
                    <rect x="4" y="4" width="3" height="16" fill="currentColor" stroke="none" />
                  </svg>
                  <span>{text('social.patreon')} ↗</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="op-section">
          <div className={styles.supportersHead}>
            <h2>{text('supporters.title')}</h2>
            <div className={styles.supportersMeta}>
              {totalSupporters > 0 && (
                <span className={styles.supportersCount}>
                  {text('supporters.count', { count: totalSupporters })}
                </span>
              )}
              {supporterStatus === 'ready' && supporterSnapshot && (
                <span className="hint">
                  {withSlots(text('supporters.updated', { time: slot('time') }), { time: <LocalTime iso={supporterSnapshot.updatedAt} precision="minute" /> })}
                </span>
              )}
            </div>
          </div>

          {supporterStatus === 'loading' && (
            <div className={styles.statusRow} role="status">
              <p className="hint">{text('supporters.loading')}</p>
            </div>
          )}

          {(supporterStatus === 'error' || supporterStatus === 'pending') && (
            <div className={styles.statusRow} role="status">
              <p className="hint">
                {supporterStatus === 'pending' ? text('supporters.pending') : text('supporters.unavailable')}
              </p>
              <button type="button" className="btn ghost btn-sm" onClick={() => setSupporterAttempt(value => value + 1)}>
                {text('supporters.retry')}
              </button>
            </div>
          )}

          {patreonSupporters && (activeTiers.length > 0 ? (
            <div className="panel supporters-tiers">
              {activeTiers.map(tier => (
                <div key={tier.id} className="supporter-tier">
                  <div className={styles.tierHeadingCol}>
                    <h3 lang={tierName(tier).lang}>{tierName(tier).text}</h3>
                    <span className={styles.tierCount}>
                      {text('supporters.members', { count: tier.supporters.length })}
                    </span>
                  </div>
                  <ul className={styles.supporterGrid}>
                    {tier.supporters.map(supporter => (
                      <li key={supporter} className={styles.supporterName}>{supporter}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.statusRow}>
              <p className="hint">{text('supporters.none')}</p>
            </div>
          ))}
        </section>
        <SponsorSection />
      </main>

      <dialog
        ref={dialogRef}
        className={`modal-box support-dialog ${styles.joinDialog}`}
        aria-labelledby="join-team-title"
        onClose={() => { setShowJoinModal(false); joinButtonRef.current?.focus(); }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
            setShowJoinModal(false);
          }
        }}
      >
        <div className={styles.dialogHead}>
          <div className={styles.dialogTitleGroup}>
            <h2 id="join-team-title" className="entity-title entity-title-sm">{text('join.title')}</h2>
          </div>
          <XButton label={text('join.close')} onClick={() => setShowJoinModal(false)} />
        </div>
        <p>{withSlots(text('join.body', { handle: slot('handle') }), { handle: <strong>{HANDLE}</strong> })}</p>
        <div className={styles.handleBox}>
          <span className={styles.handleLabel}>{text('join.handleLabel')}</span>
          <span className={styles.handleValue}>{HANDLE}</span>
        </div>
        <div className="modal-actions">
          <button type="button" className="primary btn-sm" onClick={() => setShowJoinModal(false)}>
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
