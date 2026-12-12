import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import Image from '@/components/content/ContentImage';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import LocalTime from '@/components/ui/LocalTime';
import type { AccountRecord } from '@/lib/account/accountStore';
import { bannerPulls, pullSessions, rarityCounts, type PullHistory as History, type PullReadStatus, type PullRecord } from '@/lib/account/pulls';
import { pullHistoryCsv, pullHistoryCsvFilename, pullLabels } from '@/lib/account/pullHistoryCsv';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { getOperatorIconPath, OPERATOR_PORTRAIT_PLACEHOLDER } from '@/lib/operators/operatorIcon';
import { accountArchiveKey, archiveKey, archiveStatus } from '@/lib/account/pullArchive';
import { migrateLegacyPullRows, usePullArchives } from '@/lib/account/pullArchiveStore';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import InfoPopover from '@/components/ui/InfoPopover';
import { LazyOperatorPreview } from '@/components/operators/LazyOperatorPreview';
import type { OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import StyledSelect from '@/components/ui/StyledSelect';
import styles from './CloudAccountPanel.module.css';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_TEXT } from './strings';
import { dateFormat } from '@/lib/i18n/dateFormat';

/*
 * The Account page's Pull History: what the imports have kept of the reader's headhunting, read
 * from the pull archive (lib/account/pullArchive), one entry per game account; the shown account's
 * entry unless the reader picks another. The account record itself says only when the last import
 * read the history and whether it failed (lib/account/pulls.ts PullReadStatus). The totals, each
 * banner with the six- and five-stars it gave, and every press newest first when Every pull is
 * opened, growing as the reader scrolls, and Export CSV for the reader's own charts
 * (lib/account/pullHistoryCsv.ts). Names and rarities come from pullLabels, which the CSV reads
 * too, so the two always agree.
 */

// In the site language's locale (useSiteLocale), in the device's own time zone.
const DAY = (locale: string) => dateFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
const day = (seconds: number, locale: string) => DAY(locale).format(new Date(seconds * 1000));
const percent = (part: number, total: number) => (total ? `${((part / total) * 100).toFixed(1)}%` : '0%');
const SESSIONS_PAGE = 20;

export default function PullHistory({ account, map, onImport }: { account: AccountRecord | null; map: GameAccountMap; onImport?: () => void }) {
  const archives = usePullArchives(), sync = useCloudSync(), text = useSiteText(ACCOUNT_TEXT);
  const locale = useSiteLocale();
  const [selected, setSelected] = useState('');
  // A record an older build wrote (or a backup of one, just restored) still carries its rows:
  // they move into the archive once, and the record keeps its read status.
  useEffect(() => { migrateLegacyPullRows(); }, [account]);
  const current = account ? accountArchiveKey(account) : '';
  const { archive, status, read } = useMemo(() => {
    const archive = archives.find(entry => archiveKey(entry) === (selected || current)) ?? (!account ? archives[0] : undefined);
    // The record says when the last import tried this account's history and whether it failed;
    // another account's entry knows only its last successful read.
    const read: PullReadStatus | null = archive && archiveKey(archive) === current && account?.pulls ? account.pulls
      : archive ? { readAt: archive.history.readAt, error: null } : account?.pulls ?? null;
    return { archive, status: archive ? archiveStatus(archive) : null, read };
  }, [archives, account, selected, current]);
  const remote = sync.remote?.archives?.find(entry => archive && archiveKey(entry) === archiveKey(archive));
  const cloudCount = remote?.history.rows.length ?? 0;
  const storageLabel = text(!sync.remote?.historySync ? 'pulls.browserOnly'
    : sync.status === 'error' ? 'pulls.cloudAttention'
      : sync.remote.paused ? 'pulls.cloudPaused' : 'pulls.cloudOn');
  return <>
    <div className={styles.archiveSummary}>
      {archives.length > 1 && <StyledSelect label={text('pulls.archiveAccount')} value={archive ? archiveKey(archive) : ''} onChange={setSelected}
        options={archives.map(entry => ({ value: archiveKey(entry), label: text(entry.uid === 'unknown' ? 'pulls.archiveOptionLegacy' : 'pulls.archiveOption', { name: entry.doctor ?? text('doctor'), server: entry.server.toUpperCase(), uid: entry.uid }) }))} />}
      {archive && status && <>
        <p role="status">{withSlots(text(status.oldest ? 'pulls.archivedOldest' : 'pulls.archived', { count: status.count, shown: status.count.toLocaleString('en-US'), date: status.oldest ? day(status.oldest, locale) : '', storage: slot('storage') }), { storage: <span className="account-pulls-storage">{text('pulls.storage', { storage: storageLabel })}
        <InfoPopover label={text('pulls.details')}><p>{status.readAt ? text('pulls.lastImported', { date: DAY(locale).format(new Date(status.readAt)) }) : text('pulls.notImported')} {sync.remote?.historySync
          ? text(sync.remote.paused ? 'pulls.inCloudPaused' : 'pulls.inCloud', { count: cloudCount, shown: cloudCount.toLocaleString('en-US') })
          : text('pulls.cloudOff')}</p>
        {remote?.savedAt && <p>{withSlots(text('pulls.lastSaved', { time: slot('time') }), { time: <LocalTime iso={remote.savedAt} precision="minute" /> })}</p>}
        <p>{text('pulls.importRegularly')}</p></InfoPopover></span> })}</p>
      </>}
    </div>
    <PullHistoryDetails key={archive ? archiveKey(archive) : account?.server ?? 'empty'} imported={!!account} history={archive?.history ?? null} read={read} map={map} onImport={onImport} />
  </>;
}

/** `history`: the archive entry shown, the same object while the archive is unchanged (the
 *  summaries are memoised on it); `read`: what the last import said of it; `imported`: whether
 *  any account is. */
function PullHistoryDetails({ imported, history, read, map, onImport }: { imported: boolean; history: History | null; read: PullReadStatus | null; map: GameAccountMap; onImport?: () => void }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  const listId = useId(), text = useSiteText(ACCOUNT_TEXT);
  const locale = useSiteLocale();
  const view = useMemo(() => {
    if (!history?.rows.length) return null;
    const labels = pullLabels(history, map);
    return { ...labels, counts: rarityCounts(history.rows, labels.rarity), banners: bannerPulls(history.rows, labels.rarity) };
  }, [history, map]);

  if (!imported && !history) return (
    <div className="panel account-tab-empty">
      <h2 className="entity-title entity-title-sm">{text('pulls.emptyTitle')}</h2>
      <p className="hint account-empty-note">{text('pulls.emptyBody')}</p>
      {onImport && <button type="button" className="primary btn-sm account-empty-action" aria-haspopup="dialog" onClick={onImport}>{text('page.emptyAction')}</button>}
    </div>
  );
  if (!history && !read) return <p className="hint">{text('pulls.importAgain')}</p>;
  const note = read?.error ? <p className="hint">{text(history?.rows.length ? 'pulls.readFailedKept' : 'pulls.readFailed', { error: read.error })}</p> : null;
  if (!view || !history) return <>{note ?? <p className="hint">{text('pulls.none')}</p>}</>;

  const { bannerName } = view;
  const operator = (row: PullRecord) => ({ name: view.operatorName(row), rarity: view.rarity(row), known: !!map.chars[row.char] });
  /* The whole history, one row per pull, as a spreadsheet's columns. The day in its name is read
     here, in the click, never during a render. */
  const exportCsv = () => downloadBlob(new Blob([pullHistoryCsv(history, map)], { type: 'text/csv;charset=utf-8' }), pullHistoryCsvFilename());
  /* A known operator's icon opens its quick preview, the gacha simulator's pop-up (which links
     on to the operator's page); one the id map does not know stays a picture. */
  const icon = (row: PullRecord, key: string | number, size: number) => {
    const op = operator(row);
    if (!op.known) return <span key={key} className="account-pulls-op rarity-frame" data-rarity={op.rarity}>
      <Image src={OPERATOR_PORTRAIT_PLACEHOLDER} alt={op.name} title={op.name} width={size} height={size} />
    </span>;
    const src = getOperatorIconPath(op);
    return <button key={key} type="button" className="btn-bare account-pulls-op rarity-frame lift" data-rarity={op.rarity} title={op.name}
      aria-haspopup="dialog" aria-label={text('pulls.preview', { operator: op.name })} onClick={() => setPreview({ name: op.name, icon: src, rarity: op.rarity })}>
      <Image src={src} alt="" width={size} height={size} />
    </button>;
  };
  const { counts } = view;
  const oldest = history.rows[history.rows.length - 1].at;

  return (
    <>
      {note}
      <dl className="account-pulls-stats">
        <div className="panel"><dt className="label-tag">{text('pulls.total')}</dt><dd>{counts.total.toLocaleString('en-US')}</dd></div>
        <div className="panel"><dt className="label-tag">6★</dt><dd className="rarity-6">{counts.six} <small>{percent(counts.six, counts.total)}</small></dd></div>
        <div className="panel"><dt className="label-tag">5★</dt><dd className="rarity-5">{counts.five} <small>{percent(counts.five, counts.total)}</small></dd></div>
        <div className="panel"><dt className="label-tag">{text('pulls.since')}</dt><dd>{day(oldest, locale)}</dd></div>
      </dl>

      <h3>{text('pulls.byBanner')}</h3>
      <ul className="account-pulls-banners">
        {view.banners.map((banner) => (
          <li key={banner.pool} className="account-pulls-banner panel">
            <div className="account-pulls-banner-head">
              <span className="account-pulls-banner-name">{bannerName(banner.pool)}</span>
              <span className="account-pulls-banner-meta">
                {text('pulls.bannerPulls', { count: banner.pulls, shown: banner.pulls.toLocaleString('en-US') })}
                {' · '}{banner.six.length ? text('pulls.sinceSix', { count: banner.sinceSix }) : text('pulls.noSix')}
                {' · '}{day(banner.first, locale) === day(banner.last, locale) ? day(banner.last, locale) : `${day(banner.first, locale)} – ${day(banner.last, locale)}`}
              </span>
              <button type="button" className="ghost btn-sm" aria-label={text('pulls.exportBanner', { banner: bannerName(banner.pool) })} onClick={() => downloadBlob(new Blob([pullHistoryCsv({ ...history, rows: history.rows.filter(row => row.pool === banner.pool) }, map)], { type: 'text/csv;charset=utf-8' }), `arkpedia-pulls-${banner.pool.replace(/[^a-z0-9_-]/gi, '_')}.csv`)}>{text('pulls.exportCsv')}</button>
            </div>
            {banner.six.length + banner.five.length > 0 && (
              <div className="account-pulls-ops">
                {banner.six.map((row, index) => icon(row, `6-${index}`, 64))}
                {banner.five.map((row, index) => icon(row, `5-${index}`, 64))}
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="account-pulls-list-head">
        <h3><button type="button" className="ghost btn-sm" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}><span aria-hidden="true">{open ? '▾' : '▸'}</span> {text('pulls.every')}</button></h3>
        <button type="button" className="ghost btn-sm" onClick={exportCsv} title={text('pulls.exportTitle')}>{text('pulls.exportCsv')}</button>
      </div>
      <div id={listId}>
        {open && <PullSessions rows={history.rows} bannerName={bannerName} icon={icon} />}
      </div>
      <p className="hint">
        {text('pulls.batches')}
      </p>
      {preview && <LazyOperatorPreview key={preview.name} item={preview} onClose={closePreview} nativeModal />}
    </>
  );
}

/** Group and mount individual pulls only on request; retire the rows and observer on close. */
function PullSessions({ rows, bannerName, icon }: {
  rows: PullRecord[];
  bannerName: (pool: string) => string;
  icon: (row: PullRecord, key: string | number, size: number) => ReactNode;
}) {
  const sessions = useMemo(() => pullSessions(rows), [rows]);
  const [shown, setShown] = useState(SESSIONS_PAGE);
  return <>
      <ol className="account-pulls-sessions">
        {sessions.slice(0, shown).map((session) => (
          <li key={`${session.at}|${session.pool}`} className="account-pulls-session panel">
            <div className="account-pulls-session-head">
              <LocalTime iso={new Date(session.at * 1000).toISOString()} precision="minute" />
              <span className="account-pulls-banner-meta">{bannerName(session.pool)}{session.rows.length > 1 ? ` · ×${session.rows.length}` : ''}</span>
            </div>
            <div className="account-pulls-ops">
              {session.rows.map((row, index) => icon(row, index, 64))}
            </div>
          </li>
        ))}
      </ol>
      <LoadOnScroll shown={shown} total={sessions.length} onMore={() => setShown((count) => count + SESSIONS_PAGE)} />
  </>;
}
