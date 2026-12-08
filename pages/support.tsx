import { useEffect, useRef, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import XButton from '@/components/ui/XButton';
import SponsoredSlot, { useSponsorCampaign } from '@/components/ui/SponsoredSlot';
import { SPONSOR_STRINGS } from '@/lib/sponsors/strings';
import { withContentPage } from '@/lib/content/server';
import { useReleaseTable } from '@/lib/content/context';
import LocalTime from '@/components/ui/LocalTime';
import { validSupporterSnapshot, type SupporterList, type SupporterSnapshot } from '@/lib/patreon/supporters';
import styles from '@/styles/support/support.module.css';

export default function SupportPage() {
  const fallbackSupporters = useReleaseTable<SupporterList>('patreon-supporters');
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
      <PageMeta title="Support" description="Ways to support Arkpedia and reach the people who make it." path="/support" />

      <PageHeader
        eyebrow="Rhodes Island // Support"
        title="Support"
        sub="Ways to support Arkpedia and reach the people who make it."
      />

      <main>
        <section className="op-section">
          <div className={styles.introBar}>
            <p className={styles.introText}>
              There can be a lot more features for the site, but the site will also become more
              expensive to host if so. If you&apos;d like to support, you can support in three ways!
            </p>
            <span className={styles.introMeta}>3 Channels</span>
          </div>

          <div className={styles.optionsGrid}>
            <div className={`panel support-option ${styles.optionPanel}`}>
              <div className={styles.optionHead}>
                <span className={styles.optionIndex}>01 // Community</span>
                <span className={styles.optionBadge}>Free</span>
              </div>
              <h3>For Free!</h3>
              <p className={styles.optionCopy}>Be more active in the communities I have.</p>
              <div className={styles.optionActions}>
                <a href="https://discord.gg/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title="Discord">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <rect x="4" y="6" width="16" height="12" rx="5" />
                    <circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none" />
                    <circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none" />
                  </svg>
                  <span>Discord ↗</span>
                </a>
                <a href="https://youtube.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title="YouTube">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <rect x="3" y="6" width="18" height="12" rx="4" />
                    <path d="M10 9.5 L15 12 L10 14.5 Z" fill="currentColor" stroke="none" />
                  </svg>
                  <span>YouTube ↗</span>
                </a>
                <a href="https://twitch.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title="Twitch">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <path d="M5 3 L4 7 V19 H8 V21 L11 19 H15 L20 14 V3 Z" />
                    <path d="M13 7 V12 M17 7 V12" strokeLinecap="round" />
                  </svg>
                  <span>Twitch ↗</span>
                </a>
              </div>
            </div>

            <div className={`panel support-option ${styles.optionPanel}`}>
              <div className={styles.optionHead}>
                <span className={styles.optionIndex}>02 // Contribute</span>
                <span className={styles.optionBadge}>Volunteer</span>
              </div>
              <h3>As Free Labour <span aria-hidden="true">😈</span></h3>
              <p className={styles.optionCopy}>
                Send your feedback and bugs to this Google Form, or join the team of unpaid people to make this
                site bigger and better!
              </p>
              <div className={styles.optionActions}>
                <a href="https://docs.google.com/forms/d/e/1FAIpQLScZFB0C0ZlejjrDqrLCm1_I9w4D4F_kmhOtNQJlQ7hIriVIRg/viewform?usp=sharing&ouid=112457249459874066057" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title="Feedback Form">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <rect x="5" y="3" width="14" height="18" rx="2" />
                    <path d="M8 8 H16 M8 12 H16 M8 16 H13" strokeLinecap="round" />
                  </svg>
                  <span>Feedback Form ↗</span>
                </a>
                <button ref={joinButtonRef} type="button" className="btn btn-sm support-social-link" title="Join the Team" onClick={() => setShowJoinModal(true)}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <circle cx="8.5" cy="8" r="3" />
                    <path d="M2.5 20 C2.5 15.5 5 13.5 8.5 13.5 C11.5 13.5 13.7 15 14.3 18" strokeLinecap="round" />
                    <circle cx="16" cy="9" r="2.4" />
                    <path d="M15 13.8 C18.3 14.2 20 16 20 19.5" strokeLinecap="round" />
                  </svg>
                  <span>Join the Team</span>
                </button>
              </div>
            </div>

            <div className={`panel support-option ${styles.optionPanel}`}>
              <div className={styles.optionHead}>
                <span className={styles.optionIndex}>03 // Hosting</span>
                <span className={styles.optionBadge}>Patreon</span>
              </div>
              <h3>Or Support the Page Expenses <span aria-hidden="true">🥲</span></h3>
              <p className={styles.optionCopy}>Benefits are given for paid supporters in the near future!</p>
              <div className={styles.optionActions}>
                <a href="https://patreon.com/kukkikaze" target="_blank" rel="noopener noreferrer" className="btn btn-sm support-social-link" title="Patreon">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="18" height="18">
                    <circle cx="14" cy="10" r="6" />
                    <rect x="4" y="4" width="3" height="16" fill="currentColor" stroke="none" />
                  </svg>
                  <span>Patreon ↗</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="op-section">
          <div className={styles.supportersHead}>
            <h2>Thank you to Kukkikaze’s Patreon supporters</h2>
            <div className={styles.supportersMeta}>
              {totalSupporters > 0 && (
                <span className={styles.supportersCount}>
                  {totalSupporters.toLocaleString('en-US')} {totalSupporters === 1 ? 'supporter' : 'supporters'}
                </span>
              )}
              {supporterStatus === 'ready' && supporterSnapshot && (
                <span className="hint">
                  Updated daily · Last updated <LocalTime iso={supporterSnapshot.updatedAt} precision="minute" />
                </span>
              )}
            </div>
          </div>

          {supporterStatus === 'loading' && (
            <div className={styles.statusRow} role="status">
              <p className="hint">Loading supporter acknowledgements…</p>
            </div>
          )}

          {(supporterStatus === 'error' || supporterStatus === 'pending') && (
            <div className={styles.statusRow} role="status">
              <p className="hint">
                {supporterStatus === 'pending'
                  ? 'The supporter list is updating. Please check back shortly.'
                  : 'Supporter acknowledgements are temporarily unavailable.'}
              </p>
              <button type="button" className="btn ghost btn-sm" onClick={() => setSupporterAttempt(value => value + 1)}>
                Try again
              </button>
            </div>
          )}

          {patreonSupporters && (activeTiers.length > 0 ? (
            <div className="panel supporters-tiers">
              {activeTiers.map(tier => (
                <div key={tier.id} className="supporter-tier">
                  <div className={styles.tierHeadingCol}>
                    <h3>{tier.name}</h3>
                    <span className={styles.tierCount}>
                      {tier.supporters.length.toLocaleString('en-US')} {tier.supporters.length === 1 ? 'member' : 'members'}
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
              <p className="hint">Thank you to everyone who supports Kukkikaze.</p>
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
            <span className={styles.dialogEyebrow}>Rhodes Island // Recruitment</span>
            <h2 id="join-team-title" className="entity-title entity-title-sm">Join the Team</h2>
          </div>
          <XButton label="Close Join the Team dialog" onClick={() => setShowJoinModal(false)} />
        </div>
        <p>
          If you&apos;d like to be a dedicated team member, please message <strong>@kukkikaze</strong> on Discord.
          Just let me know that you have interest and let me also know what ways you wish to contribute or help!
        </p>
        <div className={styles.handleBox}>
          <span className={styles.handleLabel}>Discord contact</span>
          <span className={styles.handleValue}>@kukkikaze</span>
        </div>
        <div className="modal-actions">
          <button type="button" className="primary btn-sm" onClick={() => setShowJoinModal(false)}>
            Got it
          </button>
        </div>
      </dialog>
    </>
  );
}

/* The section and its heading exist only while a campaign does, like the slot itself. */
function SponsorSection() {
  if (!useSponsorCampaign('support')) return null;
  return (
    <section className="op-section">
      <h2>{SPONSOR_STRINGS.supportHeading}</h2>
      <p className="support-copy">{SPONSOR_STRINGS.supportCopy}</p>
      <SponsoredSlot placement="support" />
    </section>
  );
}

export const getStaticProps = withContentPage('/support', async () => ({ props: {} }), {
  bundledWhenUnpublished: true,
  tables: { 'patreon-supporters': async () => (await import('@/data/patreon-supporters.json')).default },
});
