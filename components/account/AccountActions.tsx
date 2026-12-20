import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { usePageEdition } from '@/lib/edition/pageEdition';
import { useRouter } from 'next/router';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { ContentContext, ContentTablesContext } from '@/lib/content/context';
import type { ContentRelease } from '@/lib/content/types';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import ImportDialog from './ImportDialog';
import ProfileAvatar from './ProfileAvatar';
import { NoticeError, useNoticeText, type Notice } from '@/components/community/notice';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_SHARED_TEXT } from './sharedStrings';
import { accountNotice, type SharedAccountKey } from './accountNotice';
const DataDialog = dynamic(() => import('./DataDialog'), { ssr: false });
const AvatarPicker = dynamic(() => import('./AvatarPicker'), { ssr: false });
const CloudAccountPanel = dynamic(() => import('./CloudAccountPanel'), { ssr: false });
type Action = 'import' | 'settings';
const Context = createContext<{ open: (action: Action) => void; close:(extraQueryKeys?:readonly string[])=>Promise<boolean>; /** Which overlay is open, if any. */ active: Action | null }>({ open: () => {}, close:async()=>true, active: null });
export const useAccountActions = () => useContext(Context);

/** Overlays keep their caller mounted, including its scroll, filters and music. */
export default function AccountActions({ children }: { children: ReactNode }) {
  const [action, setAction] = useState<Action | null>(null);
  const [loaded, setLoaded] = useState<{ tables: Record<string, unknown>; release: ContentRelease | null } | null>(null);
  const [error, setError] = useState<Notice<SharedAccountKey> | null>(null);
  const text = useSiteText(ACCOUNT_SHARED_TEXT), notice = useNoticeText(ACCOUNT_SHARED_TEXT);
  const [attempt, setAttempt] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (action !== null || !restoreFocus.current) return;
    restoreFocus.current = false;
    // Restore after the modal has left the DOM; while it is open the caller is inert.
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
  }, [action]);
  const [settingsTab, setSettingsTab] = useState<'community' | 'profile' | 'saving' | 'logins' | 'data'>('profile');
  const setupOwner = useRef<string | null>(null);
  const tables = useContext(ContentTablesContext), release = useContext(ContentContext);
  const sync = useCloudSync(), router = useRouter();
  const onboarding = !!sync.remote?.profile && !sync.remote.syncReviewed;
  const requested = router.query.confirm === 'delete' ? 'data' :
    ['profile', 'community', 'saving', 'logins'].includes(String(router.query.settings)) ? String(router.query.settings) :
    router.query.account === 'welcome' || router.query.signin === 'failed' ? 'profile' : '';
  useEffect(() => {
    if (!router.isReady || !requested) return;
    setSettingsTab(requested as typeof settingsTab); setAction('settings');
  }, [router.isReady, router.pathname, requested]);
  useEffect(() => {
    const remote = sync.remote;
    if (!remote) { setupOwner.current = null; return; }
    if (!remote.profile) {
      if (setupOwner.current === remote.user.id) return;
      setupOwner.current = remote.user.id;
      setSettingsTab('profile'); setAction('settings');
    }
  }, [sync.remote]);
  const close = (extraQueryKeys:readonly string[] = []):Promise<boolean> => {
    restoreFocus.current = true;
    setAction(null);
    const query = { ...router.query };
    for (const key of ['account', 'settings', 'confirm', 'signin',...extraQueryKeys]) delete query[key];
    const navigation=requested||extraQueryKeys.some(key=>key in router.query)?router.replace({ pathname: router.pathname, query, hash: router.asPath.split('#')[1] ?? '' }, undefined, { shallow: true, scroll: false }):Promise.resolve(true);
    return navigation;
  };
  useEffect(() => {
    const dismiss = (_url: string, { shallow }: { shallow: boolean }) => { if (!shallow) setAction(null); };
    router.events.on('routeChangeStart', dismiss); return () => router.events.off('routeChangeStart', dismiss);
  }, [router.events]);
  const localTables = usePageEdition() === 'endfield' || ['game-account-map', 'import-aliases', 'material-catalogue'].every(name => tables[name] != null);
  useEffect(() => {
    if (action !== 'import' || localTables || loaded) return;
    const controller = new AbortController();
    // Load the deployment's account props only when needed, without changing routes
    // or bundling game tables into the shared header. Keep its release with its tables.
    const buildId = JSON.parse(document.getElementById('__NEXT_DATA__')?.textContent ?? '{}').buildId;
    setError(null);
    const request = fetchAsset(`${router.basePath}/_next/data/${encodeURIComponent(buildId)}/account.json`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new NoticeError<'actions.loadFailed'>({ key: 'actions.loadFailed' });
        return response.json();
      });
    // The decoder travels with the dialog. Load it in parallel with the account response.
    void Promise.all([request, import('./DataDialog')]).then(([{ pageProps }, { readAccountImport }]) => {
      if (controller.signal.aborted) return;
      const data = readAccountImport(pageProps);
      if (!data) throw new NoticeError<'actions.loadFailed'>({ key: 'actions.loadFailed' });
      setLoaded(data);
    }).catch(error => { if (!controller.signal.aborted) setError(accountNotice(error, 'actions.loadFailed')); });
    return () => controller.abort();
  }, [action, localTables, loaded, router.basePath, attempt]);
  const avatar = <AvatarPicker head={<div className="account-profile-summary"><ProfileAvatar /><h3>{text('actions.picture')}</h3></div>} />;
  return <Context.Provider value={{ open: value => {
    const active = document.activeElement as HTMLElement | null;
    const menu = active?.closest('.action-popover');
    opener.current = menu ? [...document.querySelectorAll<HTMLElement>('[aria-controls]')].find(element => element.getAttribute('aria-controls') === menu.id) ?? active : active;
    setError(null); setSettingsTab(onboarding ? 'saving' : 'profile'); setAction(value); }, close, active: action }}>
    {children}
    {!onboarding && action === 'import' && (localTables || loaded ? <ContentContext.Provider value={localTables ? release : loaded!.release}><ContentTablesContext.Provider value={localTables ? tables : loaded!.tables}><DataDialog onClose={close} /></ContentTablesContext.Provider></ContentContext.Provider> : <ImportDialog title={text('data.open')} onClose={close}><p role={error ? 'alert' : 'status'}>{notice(error) || text('actions.loading')}</p>{error && <button type="button" onClick={() => setAttempt(value => value + 1)}>{text('actions.retry')}</button>}</ImportDialog>)}
    {(onboarding || action === 'settings') && (sync.status === 'unavailable'
      ? <ImportDialog title={text('actions.settings')} onClose={close}>{avatar}</ImportDialog>
      : <CloudAccountPanel key={`${settingsTab}:${onboarding}`} settingsOnly initialSettings={onboarding ? 'saving' : settingsTab} onboarding={onboarding} pictureContent={avatar} onSettingsClose={close} onOpenData={() => { close(); setAction('import'); }} />)}
  </Context.Provider>;
}
