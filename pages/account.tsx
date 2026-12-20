import { summarySentences } from '@/lib/account/summarySpacing';
import { useEffect, useMemo, useRef, useState } from 'react';
import StatePanel from '@/components/ui/StatePanel';
import PageMeta from '@/components/layout/PageMeta';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import PageHeader from '@/components/ui/PageHeader';
import AccountBoards from '@/components/account/AccountBoards';
import ProfileCard from '@/components/account/ProfileCard';
import PullHistory from '@/components/account/PullHistory';
import CloudAccountPanel from '@/components/account/CloudAccountPanel';
import { tabPanelProps } from '@/components/ui/Tabs';
import AccountContentTabs from '@/components/account/AccountContentTabs';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import { useAccountActions } from '@/components/account/AccountActions';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
const ImportedFriends = dynamic(() => import('@/components/friends/ImportedFriends'), { ssr: false });
const FriendCollection = dynamic(() => import('@/components/friends/FriendCollection'), { ssr: false });
import { makeFriendFile, shareableRoster } from '@/lib/account/friendFile';
import { readRoster } from '@/lib/planner/roster';
import { friendOperators, type FriendOperator, type FriendSkin } from '@/lib/account/friendCatalogue';
import { packAccountPage, restoreAccountPage } from '@/lib/account/accountPageData';
import { withFriendDynamicArt } from '@/lib/skins/dynamicArtFallback';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { useReleaseTable } from '@/lib/content/context';
import { DATA_DIALOG_TABLES, fillAccountMap } from '@/lib/content/dataDialogTables';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { showAccount, useAccount, useOtherAccounts } from '@/lib/account/accountStore';
import { assistantCatalogue, type CardOutfit } from '@/lib/account/portraits';
import { SERVER_IDS } from '@/lib/account-import/records';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';
import { ACCOUNT_TEXT } from '@/components/account/strings';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { formatShortDate } from '@/lib/i18n/dateFormat';
// The eyebrow names Rhodes Island's AI as the reader's story has it: PRTS, ZOOT after Episode 15.

/*
 * The reader's Arknights account (issue #94): what it holds, and Import / export
 * (components/account/DataDialog, the same dialog the planners open). The import replaces what
 * the site keeps of it -- the account record the lists filter by (lib/account/accountStore),
 * the Operator Planner's roster and depot -- all in this browser. The profile, the counts and
 * the pull history (components/account/PullHistory) are read from that record, after hydration.
 */

interface Props {
  /** Every outfit by skin id, with its art (the card's assistant wears one). */
  skins: (CardOutfit & Partial<FriendSkin>)[];
  operators?: FriendOperator[];
}

// In the site language's locale (useSiteLocale).
const day = (iso: string, locale: string) => formatShortDate(new Date(iso), locale, { timeZone: 'UTC' });

/** "6 years, 8 months", from a date to now. */
function age(iso: string, now: number, text: ReturnType<typeof useSiteText<typeof ACCOUNT_TEXT.messages>>): string {
  const from = new Date(iso), to = new Date(now);
  let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  const years = Math.floor(months / 12), rest = months % 12;
  return years && rest ? text('page.age', { years, months: rest }) : years ? text('page.ageYears', { years }) : text('page.ageMonths', { months: rest });
}

export default function AccountPage({ skins, operators }: Props) {
  const router = useRouter();
  const actions = useAccountActions();
  const text = useSiteText(ACCOUNT_TEXT), common = useSiteText(COMMON_TEXT);
  const locale = useSiteLocale();
  const [now] = useState(() => Date.now());
  const account = useAccount();
  const { remote, providers } = useCloudSync();
  const cloudAvailable = providers.length > 0 || !!remote;
  const settingUp = !!remote && !remote.profile;
  // The other servers imported on this browser: a switch between them, once there is one.
  const others = useOtherAccounts();
  const servers = account ? SERVER_IDS.filter((id) => id === account.server || others[id]) : [];
  // The planners hold the operators and depot of the latest import, whichever server is shown.
  const latest = account ? [account, ...Object.values(others)].reduce((a, b) => (b.importedAt > a.importedAt ? b : a)) : null;
  const map = useReleaseTable<GameAccountMap>('game-account-map');
  const panel = !router.query.settings && !router.query.confirm && typeof router.query.panel === 'string' ? router.query.panel : '';
  const openPanel = (value: string) => {
    const query: typeof router.query = { ...router.query, panel: value };
    delete query.settings; delete query.confirm;
    void router.push({ pathname: '/account', query }, undefined, { shallow: true, scroll: false });
  };
  const closePanel = () => { const query = { ...router.query }; delete query.panel; void router.replace({ pathname: '/account', query }, undefined, { shallow: true, scroll: false }); };
  const tab = panel === 'pulls' || panel === 'operators' || panel === 'skins' || panel === 'following' ? panel : panel === 'friends' ? 'following' : 'profile';
  const view = panel === 'operators' || panel === 'skins' ? panel : null;
  const floor = useHeightFloor(account?.server);
  const collectionOperators = useMemo(() => operators ?? friendOperators(map, []), [operators, map]);
  const collectionSkins = useMemo(() => skins.map(skin => ({ ...skin, model: skin.model ?? null, series: skin.series ?? '' })), [skins]);

  // The outfits the account owns that the catalogue has (the card's Outfits Owned).
  const owns = useMemo(() => new Set(account?.skins ?? []), [account]);
  const ownedSkins = account ? skins.filter((skin) => owns.has(skin.id)).length : null;
  // The assistant's art and icon names, as scripts/audits/check-icon-coverage.ts checks them.
  const { outfitArt, outfitNames } = useMemo(() => assistantCatalogue(map, skins), [map, skins]);
  const profile = account?.profile;
  /* An import the reader ran from here lands on the card: when Import / export closes having
     changed the account's import, a band of light runs down the card (ProfileCard, motion.css).
     Not on load, a server switch or a tab coming back: only that close, and the mark is off
     again once the band has run. */
  const [synced, setSynced] = useState<'a' | 'b' | null>(null);
  const importOpenedAt = useRef<{ at: string | null } | null>(null);
  useEffect(() => {
    if (actions.active === 'import') {
      importOpenedAt.current ??= { at: account?.importedAt ?? null };
      return;
    }
    const opened = importOpenedAt.current;
    importOpenedAt.current = null;
    if (!opened || !account || account.importedAt === opened.at || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setSynced((current) => (current === 'a' ? 'b' : 'a'));
  }, [actions.active, account]);
  useEffect(() => {
    if (!synced) return;
    const timer = setTimeout(() => setSynced(null), 700);
    return () => clearTimeout(timer);
  }, [synced]);

  const importAction = <button type="button" className="btn-sm" aria-haspopup="dialog" onClick={() => actions.open('import')}>{text('page.emptyAction')}</button>;

  return (
    <>
      <PageMeta title={text('page.metaTitle')} description={text('page.description')} path="/account" noindex />

      <PageHeader eyebrow={text('page.eyebrow')} title={text(cloudAvailable ? 'page.title' : 'page.titleLocal')}
        sub={text(cloudAvailable ? 'page.sub' : 'page.subLocal')}
        actions={<><button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={() => actions.open('import')}>{text('page.importExport')}</button><button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={() => actions.open('settings')}>{text('page.settings')}</button></>} />

      <main>
        <CloudAccountPanel hideSettingsButton onOpenSettings={() => actions.open('settings')} onOpenData={() => actions.open('import')} />
        <AccountContentTabs id="account-content" label={text('page.tabs')} value={tab} onChange={openPanel} options={[
          { value: 'profile', label: text('page.tab.profile') }, { value: 'pulls', label: text('page.tab.pulls') }, { value: 'operators', label: text('page.tab.operators') }, { value: 'skins', label: text('page.tab.skins') }, { value: 'following', label: text('page.tab.following') },
        ]} />
        <div ref={floor.ref} {...tabPanelProps('account-content', tab)} className="account-tab-content">
        {tab === 'following' && <ImportedFriends operators={collectionOperators} skins={collectionSkins} />}
        {tab === 'pulls' && <PullHistory key={account ? `${account.server}:${account.importedAt}` : 'empty'} account={account} map={map} importAction={importAction} />}
        {view && (account ? <FriendCollection key={view} inline own friend={makeFriendFile(account, shareableRoster(account, Object.values(others), readRoster()))} operators={collectionOperators} skins={collectionSkins} view={view} onClose={closePanel} /> : <StatePanel title={text('page.emptyTitle')} actions={importAction}>{text(`page.noAccount.${view}`)}</StatePanel>)}
        {tab === 'profile' && !settingUp && <>
        {/* Drawn the same with or without an account, so the record arriving after
            hydration fills it in rather than moving everything below. */}
        {/* Drawn the same with or without an account until it arrives: the profile then
            replaces the placeholder of the same height (the Anti-Page Jump rule). */}
        <section className="op-section">
          {account && servers.length > 1 && (
            <SegmentedControl label={text('page.server')} className="account-server" value={account.server} onChange={showAccount}
              options={servers.map((id) => ({ value: id, label: common(`server.${id}`) }))} />
          )}
          {account && latest && latest.server !== account.server && (
            <p className="hint">{text('page.latest', { server: common(`server.${latest.server}`) })}</p>
          )}
          {account ? <ProfileCard account={account} map={map} outfits={ownedSkins ?? account.skins.length} outfitArt={outfitArt} outfitNames={outfitNames} collectionOwner="self" synced={synced} onOperators={() => openPanel('operators')} onSkins={() => openPanel('skins')} /> : (
            /* The empty state is the same height as the profile card it replaces
               (Anti-Page-Jump), but not the same frame: a namecard without art is a
               grey wash, and the instruction on it read as a failed load. */
            <div className="account-card account-card-empty">
              <div className="account-empty">
                <h2 className="entity-title entity-title-sm">{text('page.emptyTitle')}</h2>
                <p className="hint account-empty-note">{text('page.empty')}</p>
                {importAction}
                <dl className="account-empty-holds">
                  {(['profile', 'pulls', 'operators', 'skins'] as const).map((tab) => <div key={tab}><dt>{text(`page.tab.${tab}`)}</dt><dd>{text(`page.holds.${tab}`)}</dd></div>)}
                </dl>
              </div>
            </div>
          )}
          {account && (
            <p className="hint">
              {summarySentences(locale,
                profile?.registeredAt ? text('page.registered', { date: day(profile.registeredAt, locale), age: age(profile.registeredAt, now, text) }) : '',
                text('page.imported', { date: day(account.importedAt, locale), server: common(`server.${account.server}`) }),
                profile?.secretary ? text('page.assistant', { operator: profile.secretary }) : '')}
            </p>
          )}
        </section>
        <AccountBoards />
        </>}
        {floor.spacer}</div>
      </main>

    </>
  );
}

AccountPage.restorePageProps = restoreAccountPage;

/* Older releases may lack /account. Its collection catalogue is compiled into
   the bundle; regeneration must not scan source files absent from the runtime. */
export const getStaticProps = withPageTransport(withContentPage<Props>('/account', async () => {
  const {accountCatalogue}=await import('@/lib/community/catalogues');
  const catalogue=await accountCatalogue();
  return {props:await withFriendDynamicArt(catalogue)};
}, {
  bundledWhenUnpublished: true,
  tables: DATA_DIALOG_TABLES,
  finalize: async props => withFriendDynamicArt(await fillAccountMap(props)),
}), packAccountPage);
