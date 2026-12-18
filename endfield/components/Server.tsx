import { createContext, useContext, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ICONS } from '@/components/layout/NavIcons';
import MusicVisualizerSetting from '@/components/music/MusicVisualizerSetting';
import { SITE_EDITION } from '@/lib/edition/editions';
import GameArt from './GameArt';
import { siteHref } from '../lib/siteHref';
import ActionPopover, { SETTINGS_MENU_CAP } from '@/components/ui/ActionPopover';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { createLocalStore } from '@/lib/tier-list/localStore';
import { useReaderClock } from '@/lib/time/readerClock';
import { replayClockSync } from '@/lib/ui/clockSync';
import { switchTheme } from '@/lib/ui/themeSwitch';
import { localReset, resetTime, servers, serverTime, serverZone, type Server } from '../lib/server';
import { THEME_COLOR } from '../lib/theme';
import styles from './Server.module.css';

const preference = createLocalStore<Server>('arkpedia-endfield-server', 'endfieldServerChanged', raw => {
  try {
    const value: unknown = raw && JSON.parse(raw);
    return value === 'americas' || value === 'asia' ? value : null;
  } catch { return null; }
}, 'americas');

// The reader's own switch, not the store: a stored server arriving at hydration, or from
// another tab, changes the times without the re-sync blink (lib/ui/clockSync.ts).
export function choose(server: Server) {
  preference.write(server);
  replayClockSync();
}

const Clock = createContext<{ server: Server; time: ReturnType<typeof serverTime> | null }>({ server: 'americas', time: null });

// One reader clock for the desktop bar, mobile bar, drawer and settings. Blank
// times on the static export and first render keep hydration independent of locale.
export function ServerProvider({ children }: { children: ReactNode }) {
  const [server] = preference.use();
  const now = useReaderClock(0, { tickMs: 1000, onFocus: true });
  return <Clock.Provider value={{ server, time: now ? serverTime(now, server) : null }}>{children}</Clock.Provider>;
}

/** The reader's game server, for a page whose times depend on it. The default until hydration. */
export const useServer = () => preference.use()[0];

export function ServerClock({ variant = 'bar' }: { variant?: 'bar' | 'mobile' | 'drawer' }) {
  const { server, time } = useContext(Clock);
  const mobile = variant === 'mobile';
  const zone = serverZone(server);
  const next = server === 'americas' ? 'asia' : 'americas';
  const clock = time?.clock ?? '--:--';
  const remaining = time?.remaining ?? '--h --m';
  const switchLabel = `Switch to ${servers[next].name}`;
  const region = `${servers[server].name} (${zone})`;
  return <button type="button" className={`btn-bare site-nav-clock site-nav-clock-${variant} ${styles.clock}`}
    title={`${region}. Daily reset at ${resetTime} server time. ${switchLabel}`}
    aria-label={`Server time ${clock}, ${region}. Daily reset at ${resetTime} in ${remaining}. ${switchLabel}`}
    onClick={() => choose(next)}>
    <span className="site-nav-clock-label">{mobile ? zone : 'Server time'}</span>
    <span className="site-nav-clock-time">{clock}</span>
    <span className="site-nav-clock-sep" aria-hidden="true" />
    <span className="site-nav-clock-label">{mobile ? 'Reset' : `${zone} reset`}</span>
    <span className="site-nav-clock-reset">{remaining}</span>
  </button>;
}

export const serverOptions = (Object.keys(servers) as Server[]).map(value => ({
  value,
  label: <span className="site-server-option">{servers[value].name}<span className="site-server-zone">{serverZone(value)}</span></span>,
}));

function Preferences({ accountSettings }: { accountSettings?: ReactNode }) {
  const { server, time } = useContext(Clock);
  const [light, setLight] = useState(() => document.documentElement.dataset.theme === 'light');
  const next = light ? 'dark' : 'light';
  // Arkpedia's wipe and storage (lib/ui/themeSwitch.ts), with this site's chrome colour.
  const toggleTheme = () => switchTheme(next, { themeColor: THEME_COLOR[next], render: () => setLight(next === 'light') });
  return <>
    <p className="label-tag">Game server</p>
    <SegmentedControl label="Game server" className="site-server-options" options={serverOptions} value={server} onChange={choose} />
    <dl className="site-server-times">
      <dt>Server time</dt><dd>{time?.clock} {serverZone(server)}</dd>
      <dt>Daily reset</dt><dd>{resetTime} ({time?.remaining})</dd>
      <dt>Next reset (local)</dt><dd>{time && <time dateTime={new Date(time.reset).toISOString()}>{localReset(time.reset)}</time>}</dd>
    </dl>
    <p className="label-tag">Appearance</p>
    <button type="button" className="theme-toggle theme-toggle-menu btn-bare site-nav-popitem" onClick={toggleTheme}>
      <GameArt src="/endfield/operators/Zhuang%20Fangyi.webp" alt="" width={22} height={22} />
      Switch to {next} theme
    </button>
    {SITE_EDITION !== 'endfield' && <>
      <p className="label-tag">Audio</p>
      <MusicVisualizerSetting menu />
    </>}
    <p className="label-tag">Account and data</p>
    {accountSettings ?? <Link className="site-nav-popitem" prefetch={false} href={siteHref('/account?settings=profile')}>
      <span className="site-nav-icon" aria-hidden="true">{ICONS.profile}</span>Account settings
    </Link>}
    <Link className="site-nav-popitem" prefetch={false} href={siteHref('/cookies')}>
      <span className="site-nav-icon" aria-hidden="true">{ICONS.privacy}</span>Privacy choices
    </Link>
  </>;
}

export function Settings({ accountSettings }: { accountSettings?: ReactNode }) {
  return <ActionPopover navigation label="Settings" width={288} cap={SETTINGS_MENU_CAP} align="end" trigger={
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path strokeLinejoin="round" d="m9 2-.7 2.4-2 1.2-2.4-.6-3 5.2L3 12l-2.1 1.8 3 5.2 2.4-.6 2 1.2L9 22h6l.7-2.4 2-1.2 2.4.6 3-5.2L21 12l2.1-1.8-3-5.2-2.4.6-2-1.2L15 2Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  }>
    <Preferences accountSettings={accountSettings} />
  </ActionPopover>;
}
