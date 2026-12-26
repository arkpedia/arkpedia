import { useEffect, useRef, useState } from 'react';
import AnnouncementTicker from '@/components/layout/AnnouncementTicker';
import MaintenanceNotice from '@/components/home/MaintenanceNotice';
import { useContentUrl, useReleaseTable } from '@/lib/content/context';
import type { SssCycle } from '@/lib/schedule/sssCycle';
import { useReaderClock } from '@/lib/time/readerClock';
import { events } from './WristEvents';
import WristDisplay, { type WristModule } from './WristDisplay';
import LobbyHome from './LobbyHome';
import { useHomePanels, type HomePageProps } from '@/lib/home/useHomePanels';
import WallPage, { useWallPage } from './WallPage';
import { mountBridge, type Station } from './mountBridge';
import styles from './Landship.module.css';

const stations: Station[] = ['operators', 'story', 'schedule'];
const names = { operators: 'Operators', story: 'Story archive', schedule: 'Events' };
const lobbyViews: Station[] = ['schedule', 'story', 'operators'];
const lobbyNames = { schedule: 'Events', story: 'Reception', operators: 'Operators' };

function CornerArrow() {
  return (
    <svg
      className={styles.arrow}
      aria-hidden="true"
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
    >
      <path d="M4 24 23 5H7M23 5v16" />
    </svg>
  );
}

function Displays({ open }: { open: (station: Station) => void }) {
  return (
    <>
      <button
        className={`btn-bare ${styles.screen}`}
        data-display="operators"
        aria-label="Open operator files for Amiya"
        onClick={() => open('operators')}
      >
        <span className={styles.operatorArt} />
        <span className={styles.topline}>
          Operator files <CornerArrow />
        </span>
        <span className={styles.rank}>★★★★★</span>
        <span className={styles.name}>Amiya</span>
        <span className={styles.job}>Caster</span>
        <span className={styles.badge} />
        <span className={styles.identity}>R001</span>
        <span className={styles.barcode} />
      </button>
      <button
        className={`btn-bare ${styles.screen}`}
        data-display="story"
        aria-label="Open Story archive, Evil Time Part 1"
        onClick={() => open('story')}
      >
        <span className={styles.storyArt} />
        <span className={styles.topline}>
          Story archive <small>MAIN THEME</small>
        </span>
        <span className={styles.edition}>Chapter 00</span>
        <span className={styles.title}>Evil Time</span>
        <span className={styles.part}>Part 1</span>
        <span className={styles.read}>
          Read prologue{' '}
          <svg viewBox="0 0 32 24" width="36" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M1 12H30L19 1m11 11L19 23" />
          </svg>
        </span>
        <span className={styles.target} />
        <span className={styles.city}>
          Chernobog <i /> Ursus
        </span>
      </button>
      <button
        className={`btn-bare ${styles.screen}`}
        data-display="schedule"
        aria-label="Open event schedule"
        onClick={() => open('schedule')}
      >
        <span className={styles.topline}>
          Event schedule <CornerArrow />
        </span>
        <span className={styles.eventArt} style={{ backgroundImage: 'url(' + events[0].image + ')' }} />
        <span className={styles.event}>
          {events[0].name}
          <small>{events[0].date}</small>
        </span>
        <span className={styles.event}>
          {events[1].name}
          <small>{events[1].date}</small>
        </span>
      </button>
    </>
  );
}

function LobbyNotices({ pageProps, reading }: { pageProps: HomePageProps; reading: boolean }) {
  const sssCycle = useReleaseTable<SssCycle>('sss-cycle');
  const now = useReaderClock(pageProps.now, { tickMs: 1000, onFocus: true });
  return (
    <>
      {!reading && <AnnouncementTicker sssCycle={sssCycle} maintenance={pageProps.maintenance} />}
      <MaintenanceNotice maintenance={pageProps.maintenance} now={now} />
    </>
  );
}

function LobbyPanels({ pageProps, open }: { pageProps: HomePageProps; open: (href: string) => void }) {
  const home = useHomePanels(pageProps);
  return <LobbyHome open={open} home={home} />;
}

export default function Landship({ lobby, pageProps }: { lobby: boolean; pageProps: HomePageProps }) {
  const stage = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<WristModule | null>(null);
  const wall = useWallPage(lobby);
  const contentUrl = useContentUrl();
  const [station, setStation] = useState<Station>(lobby ? 'schedule' : 'story');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = stage.current!;
    if (!element.querySelector('canvas')!.getContext('webgl2', { antialias: true, alpha: false })) {
      setFailed(true);
      return;
    }
    return mountBridge(element, setStation, lobby, contentUrl);
  }, [lobby, contentUrl]);

  return (
    <main
      className={styles.viewport}
      data-lobby={lobby || undefined}
      aria-label={lobby ? 'Rhodes Island lobby' : 'Rhodes Island command bridge'}
    >
      {lobby && <LobbyNotices pageProps={pageProps} reading={!!wall.href} />}
      <div
        ref={stage}
        data-facing={station}
        className={styles.stage}
        data-active={current !== null || undefined}
        data-reading={wall.href ? true : undefined}
        inert={current !== null}
      >
        <canvas aria-hidden="true" />
        {lobby ? (
          <>
            <div className={styles.home} inert={!!wall.href}>
              <LobbyPanels open={wall.open} pageProps={pageProps} />
            </div>
            <div data-readout="" className={styles.readout}>
              {wall.href && <WallPage key={wall.href} href={wall.href} close={wall.close} />}
            </div>
          </>
        ) : (
          <Displays open={setCurrent} />
        )}
        {failed ? (
          <p role="alert">Enable WebGL 2 to visit Rhodes Island.</p>
        ) : (
          <div className={styles.dial} data-stations="" role="group" aria-label="Turn to screen">
            {(lobby ? lobbyViews : stations).map((key) => (
              <button type="button" key={key} aria-pressed={station === key} onClick={() => setStation(key)}>
                {(lobby ? lobbyNames : names)[key]}
              </button>
            ))}
          </div>
        )}
      </div>
      {current && (
        <WristDisplay module={current} lobby={lobby} onModule={setCurrent} onClose={() => setCurrent(null)} />
      )}
    </main>
  );
}
