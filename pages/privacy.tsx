import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import InformationLayout from '@/components/ui/InformationLayout';
import styles from '@/styles/legal/legal.module.css';

export default function PrivacyPage() {
  return (
    <>
      <PageMeta title="Privacy notice" description="How Arkpedia handles your data." path="/privacy" />
      <PageHeader
        eyebrow="Rhodes Island // Privacy"
        title="Privacy notice"
        sub="What Arkpedia stores, why it is used, and the choices you have."
      />
      <InformationLayout
        sections={[
          { id: 'contact', label: 'Contact' },
          { id: 'browser', label: 'Browser saves' },
          { id: 'accounts', label: 'Accounts & cloud saves' },
          { id: 'community', label: 'Community sharing' },
          { id: 'imports', label: 'Game imports' },
          { id: 'media', label: 'Analytics & media' },
          { id: 'providers', label: 'Service providers' },
          { id: 'rights', label: 'Your rights' },
        ]}
      >
        <section id="contact" className="information-section reading-copy">
          <div className={styles.metaStrip}>
            <span className={styles.updatedTag}>Updated 13 November 2026</span>
          </div>

          <div className={styles.summaryGrid}>
            <div className={`panel ${styles.summaryCard}`}>
              <span className={styles.eyebrowTag}>No account needed</span>
              <p className={styles.summaryCopy}>Browse, plan and save locally in your browser without signing in.</p>
            </div>
            <div className={`panel ${styles.summaryCard}`}>
              <span className={styles.eyebrowTag}>E2E encrypted relay</span>
              <p className={styles.summaryCopy}>Yostar account tokens stay end-to-end encrypted and never reach our servers.</p>
            </div>
            <div className={`panel ${styles.summaryCard}`}>
              <span className={styles.eyebrowTag}>Opt-in by default</span>
              <p className={styles.summaryCopy}>Analytics, external media and community sharing stay off until enabled.</p>
            </div>
          </div>

          <h2 className="entity-title">Who to contact</h2>
          <div className={styles.contactGrid}>
            <div className={`panel ${styles.contactCard}`}>
              <span className={styles.eyebrowTag}>Maintainer &amp; privacy contact · Switzerland</span>
              <span className={styles.contactPerson}><span className="information-name">JungerMin</span></span>
              <a className={styles.monoLink} href="mailto:jungermin@arkpedia.net">jungermin@arkpedia.net</a>
              <p className={styles.cardHint}>
                Arkpedia’s current maintainer and privacy contact, based in Switzerland.
              </p>
            </div>
            <div className={`panel ${styles.contactCard}`}>
              <span className={styles.eyebrowTag}>Founder, owner &amp; sponsorships</span>
              <span className={styles.contactPerson}>Kukkikaze</span>
              <a className={styles.monoLink} href="mailto:kukkikaze@arkpedia.net">kukkikaze@arkpedia.net</a>
              <p className={styles.cardHint}>
                Kukkikaze is the site’s founder and owner. Contact here for sponsorships and inquiries unrelated to the Arkpedia website.
              </p>
            </div>
          </div>
        </section>

        <section id="browser" className="information-section reading-copy">
          <h2 className="entity-title">Browsing and browser saves</h2>
          <p>
            You can browse without an Arkpedia account. Features you use may save your theme, selected server, plans,
            favourites, playlists, story progress, imported friend profiles, imported game data and pull archive in{' '}
            <strong>localStorage</strong> or <strong>sessionStorage</strong> on your device. Profile-picture choices also
            stay in this browser.
          </p>
          <div className={styles.calloutWell}>
            <span className={styles.calloutLabel}>Retention &amp; clearing</span>
            <p>
              Browser data remains until you remove it, your browser clears it, or a feature replaces it. Import / export
              lets you back up and clear Arkpedia’s browser data. Clearing browser data does not delete an Arkpedia cloud
              account.
            </p>
          </div>
        </section>

        <section id="accounts" className="information-section reading-copy">
          <h2 className="entity-title">Optional Arkpedia accounts and cloud saves</h2>
          <p>
            On deployments offering sign-in, Google or Discord supplies account identifiers and email information needed
            for login. Arkpedia stores authentication records, session information and the username and catalogue profile
            picture you choose. Provider profile pictures are not used as your public Arkpedia avatar.
          </p>
          <p>
            Cloud saving has separate controls for personal settings and plans, pull history, and imported game snapshots.
            Depending on what you enable, saves can include your game UID and Doctor name, operators and builds, skins,
            inventory, stage progress and base information. Your imports and pull archive are private account data.
          </p>
          <div className={styles.calloutWell}>
            <span className={styles.calloutLabel}>Account lifecycle &amp; backups</span>
            <p>
              Account records remain while the account exists. Cloud saves and archives remain until you delete them, stop
              saving the relevant category, or delete your Arkpedia account. Account settings offers category controls and
              deletion. Deleted data may remain in restricted disaster-recovery backups for up to 30 days. Backups are not
              used for normal account access.
            </p>
          </div>
        </section>

        <section id="community" className="information-section reading-copy">
          <h2 className="entity-title">Optional community sharing</h2>
          <p>
            Where community sharing is available, Account settings → Community offers separate, initially off choices for
            aggregate statistics, sharing your imported friend tag, and opening friend requests. Private cloud saving does
            not enable any of them. You can contribute without saving your full game snapshot to the cloud.
          </p>

          <div className={styles.topicStack}>
            <div className={`panel ${styles.topicPanel}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>Aggregate operator &amp; outfit stats</span>
                <span className={styles.eyebrowTag}>Min. 10 contributors / server</span>
              </div>
              <p>
                Operator and outfit statistics use only operator ownership, promotions and levels, masteries (including
                training in progress), module stages, owned outfits and equipped outfits from opted-in imports. Percentages
                use each opted-in game account’s latest import, regardless of age, and appear once a server has at least 10
                contributors; individual owner groups may be smaller. Visitors receive aggregate counts, not individual
                rosters or friend tags. A private keyed fingerprint of the game UID and server prevents duplicate
                contributions; the raw UID is not stored with community data.
              </p>
            </div>

            <div className={`panel ${styles.topicPanel}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>Replays &amp; Music Discover charts</span>
                <span className={styles.eyebrowTag}>Combined counts only</span>
              </div>
              <p>
                The Contribute to community stats choice also includes anonymous squad, deployment and recorded
                skill-activation counts from saved runs across your game accounts. Saving replays alone does not enable
                community sharing. Public rankings need at least 10 replay contributors in the selected region or stage. You
                can withdraw this contribution without deleting private saves; turning off community stats removes these
                runs from public aggregates.
              </p>
              <p>
                Music Discover’s daily chart counts one favourite per song per participating Arkpedia account. Accounts
                with Contribute to community stats enabled contribute their synced music favourites. Turning off this choice
                in Community sharing removes their favourites from the next daily chart. Only combined song counts are
                published.
              </p>
            </div>

            <div className={`panel ${styles.topicPanel}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>Polls &amp; ballots</span>
                <span className={styles.eyebrowTag}>Drip Awards · Pull or Skip</span>
              </div>
              <p>
                The Drip Awards poll requires an Arkpedia account. Your ratings and ballot revisions are stored privately so
                you can update them. Visitors see combined results. Account deletion removes your account ballots. Pull or
                Skip also accepts anonymous entries: a secure, browser-specific cookie lasting up to one year identifies
                your entry so you can update it. Its operator choices and revision are stored when you submit. Drafts stay
                in browser storage, and share links include the choices in a URL fragment. Submitting with an account
                replaces this browser’s anonymous entry. Clearing the cookie loses access to an anonymous entry.
              </p>
            </div>

            <div className={`panel ${styles.topicPanel}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>Support unit finder &amp; friend reports</span>
                <span className={styles.eyebrowTag}>7-day listing window</span>
              </div>
              <p>
                Sharing a friend tag and opening requests together publish your imported Doctor name and #number, avatar,
                banner, account level, operator and skin counts, server, currently equipped support units and their builds
                (including skill ranks, masteries, potential and worn outfits), open friend-slot count and import date in
                the <Link href="/community/support-units">support finder</Link>. Listings appear only with known open slots
                and imports no older than seven days. Imports are editable snapshots, not verified ownership; availability
                can change in-game. Public details can be copied by visitors.
              </p>
              <p>
                New imports can update an existing sharing choice while Arkpedia is open. A manual game import may make one
                additional request for the friend-list count; Arkpedia retains the count, not other players’ IDs or
                profiles, and does not poll game services in the background.
              </p>
              <p>
                Signed-in members can report that a listed player’s friend list is full or has room. We store the reporter’s
                account ID privately, the listed account, the import being checked, the observation and its time. Public
                results show only aggregate report counts from the last 24 hours. One observation per reporter counts; three
                full reports outnumbering Has room reports temporarily hide a listing. You can remove your own report; Stop
                all sharing removes all reports you made. A fresh import, withdrawal of the listing or deletion of either
                account removes the associated reports; older reports are excluded and may also be removed when you report
                again.
              </p>
            </div>

            <div className={`panel ${styles.topicPanel} ${styles.topicSpan}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>Withdrawal, retention &amp; Patreon</span>
                <span className={styles.eyebrowTag}>Daily refresh</span>
              </div>
              <p>
                Shared snapshots remain until replaced, you turn off the relevant choice, use Stop all sharing, or delete
                your Arkpedia account. Support-listing expiry removes listings from results, not from storage. Withdrawal
                removes the active contribution or listing; minimal consent state remains until account deletion to prevent
                older requests from publishing again. Clearing browser data or stopping private cloud saving does not
                withdraw community sharing. Deleted community data may remain in restricted disaster-recovery backups for up
                to 30 days.
              </p>
              <p>
                The Support page refreshes Kukkikaze’s Patreon acknowledgements daily. It displays active supporters’ public
                profile names and membership tiers, respecting hidden identities and private memberships. API credentials
                and refreshed tokens stay in private server storage; member emails, addresses and payment history are not
                published. If Patreon is temporarily unavailable, the last successful list remains available with its update
                date.
              </p>
            </div>
          </div>
        </section>

        <section id="imports" className="information-section reading-copy">
          <h2 className="entity-title">Importing from Arknights</h2>
          <div className={styles.importGrid}>
            <div className={`panel ${styles.securityPanel}`}>
              <span className={styles.eyebrowTag}>End-to-end encrypted TLS relay</span>
              <p>
                <strong>Arkpedia’s servers and maintainers never receive, see or store your actual Yostar account token.</strong>{' '}
                Your browser exchanges it with Yostar/game services through an end-to-end encrypted TLS connection. Arkpedia’s
                relay forwards encrypted bytes it cannot decrypt; it can process connection metadata, but cannot read your
                token or the sign-in contents. Yostar credentials are excluded from Arkpedia cloud saves and backup exports.
              </p>
            </div>
            <div className={styles.calloutWell}>
              <span className={styles.calloutLabel}>Remembered game sign-in</span>
              <p>
                If you explicitly choose to remember a game sign-in, the email, tokens and device information are stored{' '}
                <strong>only in your own browser</strong> for later imports, never on Arkpedia’s servers. Otherwise, tokens
                remain in browser memory for the import. Remove the remembered login in Import / export, or clear this
                browser’s site data. Never send these credentials in a privacy request.
              </p>
            </div>
          </div>
        </section>

        <section id="media" className="information-section reading-copy">
          <h2 className="entity-title">Analytics and external media</h2>
          <p>
            Optional analytics is off until you allow it in <Link href="/cookies">Privacy choices</Link>. Arkpedia uses
            Cloudflare Web Analytics for usage/performance statistics. Account records and imported game data are not sent
            as analytics events.
          </p>
          <p>
            External playback asks permission before loading the YouTube player or starting external music. YouTube/Google
            and Monster Siren may receive connection information when you allow playback. Public images and thumbnails can
            also load from external hosts as you browse.
          </p>
          <p>
            You can withdraw optional choices at any time. Applying a withdrawal reloads the page to stop already loaded
            analytics and media. The providers’ own privacy policies apply to their services.
          </p>
        </section>

        <section id="providers" className="information-section reading-copy">
          <h2 className="entity-title">Service providers and reasons for processing</h2>
          <p>
            Cloudflare provides hosting, delivery and optional analytics. Cloudflare hosts account storage on
            account-enabled deployments. GitHub hosts project sources and some public assets. Hosting and relay providers
            receive ordinary connection information such as IP addresses, request times, requested resources and browser
            details for delivery, reliability and security.
          </p>
          <p>
            Requested account, import and storage features are processed to provide those services. Security and reliability
            processing supports the legitimate interest of running and protecting the site. Optional analytics and external
            playback use your consent. These providers may process data outside your country; their privacy and transfer
            information is linked below.
          </p>
          <div className={styles.providerGrid}>
            <a className={styles.providerLink} href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener noreferrer">
              <span className={styles.providerMeta}>
                <span className={styles.providerName}>Cloudflare privacy policy</span>
                <span className={styles.providerRole}>Hosting · Storage · Analytics</span>
              </span>
              <span className={styles.providerArrow} aria-hidden="true">↗</span>
            </a>
            <a className={styles.providerLink} href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener noreferrer">
              <span className={styles.providerMeta}>
                <span className={styles.providerName}>GitHub privacy statement</span>
                <span className={styles.providerRole}>Source · Public assets</span>
              </span>
              <span className={styles.providerArrow} aria-hidden="true">↗</span>
            </a>
            <a className={styles.providerLink} href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
              <span className={styles.providerMeta}>
                <span className={styles.providerName}>Google privacy policy</span>
                <span className={styles.providerRole}>Sign-in · YouTube playback</span>
              </span>
              <span className={styles.providerArrow} aria-hidden="true">↗</span>
            </a>
            <a className={styles.providerLink} href="https://discord.com/privacy" target="_blank" rel="noopener noreferrer">
              <span className={styles.providerMeta}>
                <span className={styles.providerName}>Discord privacy policy</span>
                <span className={styles.providerRole}>Optional sign-in</span>
              </span>
              <span className={styles.providerArrow} aria-hidden="true">↗</span>
            </a>
          </div>
        </section>

        <section id="rights" className="information-section reading-copy">
          <h2 className="entity-title">Your choices and rights</h2>
          <p>
            Use <Link href="/account">My account</Link> for exports and account settings, or{' '}
            <Link href="/cookies">Privacy choices</Link> to change optional services. Browser-only saves belong to the
            browser where they were made; Arkpedia cannot retrieve a local-only copy from another device.
          </p>
          <p>
            Where applicable, you can request access, correction, deletion or portability, object to processing, request
            restriction, withdraw consent, and complain to your local data-protection authority. Contact the email above
            privately. We may need proportionate verification before acting on account data; do not post personal data in
            public GitHub issues.
          </p>
          <div className={styles.actionRow}>
            <Link className="btn ghost btn-sm" href="/account">My account</Link>
            <Link className="btn ghost btn-sm" href="/cookies">Cookies &amp; privacy choices</Link>
          </div>
        </section>
      </InformationLayout>
    </>
  );
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
