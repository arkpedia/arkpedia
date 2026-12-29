import { clearReplays } from '@/lib/replays/store';
import { usePageEdition } from '@/lib/edition/pageEdition';
import { useState } from 'react';
import type { PaidPack } from '@/lib/pulls/paidPacks';
import GameSignIn from '@/components/account-import/GameSignIn';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { SERVER_IDS, type ServerId } from '@/lib/account-import/records';
import { readSavedLogin } from '@/lib/account-import/savedLogin';
import { storedAccount } from '@/lib/account/accountStore';
import { siteServerNow } from '@/lib/time/siteServer';
import ImportDialog from '@/components/account/ImportDialog';
import InfoPopover from '@/components/ui/InfoPopover';
import { useReleaseTable } from '@/lib/content/context';
import { depotNames, type MaterialCatalogue } from '@/lib/farming/materialCatalogue.mjs';
import { unheldSummary, type ImportAliases, type UnheldSay } from '@/lib/planner/foreignImport';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { loadFromFile } from '@/lib/planner/fileTransfer';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { storePlannerTransfer } from '@/lib/planner/storeTransfer';
import type { TransferSay } from '@/lib/planner/transfer';
import { PULL_PLAN_KEY, type SavedPullPlan } from '@/lib/pulls/plan';
import { writePastProgress } from '@/lib/pulls/pastProgress';
import { importGameAccount, type ImportResult } from '@/lib/account/importAccount';
import type { PullRead } from '@/lib/account/pulls';
import { isResettingBrowserData, resetBrowserData } from '@/lib/account/resetData';
import { applyBackup, formatBackup, type ParsedBackup } from '@/lib/account/backup';
import { readImportFile } from '@/lib/account/importFile';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { accountClient } from '@/lib/cloud-account/client';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { NoticeError, useNoticeText } from '@/components/community/notice';
import { COMMON_TEXT } from '@/components/ui/strings';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { summarySentences, summarySeparator } from '@/lib/account/summarySpacing';
import { ACCOUNT_TEXT } from './strings';
import { accountNotice, type AccountKey, type AccountNotice } from './accountNotice';

export { readAccountImport } from '@/lib/account/accountPageTables';

type Say = ReturnType<typeof useSiteText<typeof ACCOUNT_TEXT.messages>>;
const count = (n: number) => ({ count: n, shown: n.toLocaleString('en-US') });

/** "Imported: 412 operators, 375 skins, 77 materials, 1,840 stages cleared and your profile." */
function importedSummary(result: ImportResult, text: Say, locale: string): string {
  const counts = [text('summary.operators', count(result.operators)), text('summary.skins', count(result.record.skins.length)),
    text('summary.materials', count(result.materials)), text('summary.stages', count(result.record.cleared.length))].join(summarySeparator(locale, text('summary.join')));
  return text(result.record.profile ? 'dataDialog.importedProfile' : 'dataDialog.imported', { counts });
}

/** The skill the Training Room is raising, counted in the planner as already raised. */
function trainingSummary(result: ImportResult, text: Say, name: (operator: string) => string): string {
  const t = result.training;
  return t ? text('summary.training', { operator: name(t.operator), skill: t.skill + 1, mastery: t.mastery }) : '';
}

/** What came of the pull history: how many this import read, or why none. The reason is the
 *  sign-in's own words, as it gave them (components/account-import/GameSignIn). */
function pullsSummary(read: PullRead, text: Say): string {
  if (!read.rows) return text('summary.pullsFailed', { error: read.error ?? text('summary.pullsNoReason') });
  return text('summary.pulls', count(read.rows.length));
}

/*
 * Import / export: the one dialog for everything the site keeps of the reader, on the Account
 * page and the shared on-demand AccountActions overlay. From the game
 * (components/account-import/GameSignIn); from a file or pasted text, whatever
 * lib/account/importFile reads; an export of all of it (lib/account/backup); and Forget everything.
 * Only Arknights needs the account tables for the game and planner importers.
 */
type DialogProps = { onClose: () => void; initialView?: 'game' | 'backups' | 'browser' };
type GameTables = { map: GameAccountMap; aliases: ImportAliases; catalogue: MaterialCatalogue };

export default function DataDialog(props: DialogProps) {
  return usePageEdition() === 'endfield' ? <TransferDialog {...props} game={null} /> : <ArknightsDialog {...props} />;
}

function ArknightsDialog(props: DialogProps) {
  const map = useReleaseTable<GameAccountMap>('game-account-map');
  const aliases = useReleaseTable<ImportAliases>('import-aliases');
  const catalogue = useReleaseTable<MaterialCatalogue>('material-catalogue');
  return <TransferDialog {...props} game={{ map, aliases, catalogue }} />;
}

function TransferDialog({ onClose, initialView = 'game', game }: DialogProps & { game: GameTables | null }) {
  const [result, setResult] = useState<{ imported: ImportResult; pulls: PullRead } | null>(null);
  const [note, setNote] = useState<AccountNotice | null>(null);
  const [exporting, setExporting] = useState(false);
  const [pasted, setPasted] = useState('');
  const locale = useSiteLocale();
  const official = useOfficialRecordNames();
  const text = useSiteText(ACCOUNT_TEXT), common = useSiteText(COMMON_TEXT), notice = useNoticeText(ACCOUNT_TEXT);
  /** What a planner file brought in, and what a load skipped, in the reader's language. */
  const transfer: TransferSay = (key, params) => text(`transfer.${key}`, params);
  const unheld: UnheldSay = (key, params) => {
    const value = text(`unheld.${key}`, params);
    return key === 'namesJoin' || key === 'partsJoin' ? summarySeparator(locale, value) : value;
  };
  /** A store a backup holds, by its key; one this build has no message for keeps its own label. */
  const storeLabel = (store: { key: string; label: string }) => Object.hasOwn(ACCOUNT_TEXT.messages, `store.${store.key}`) ? text(`store.${store.key}` as AccountKey) : store.label;
  // The shared backup is site-wide. Only Arknights supports a direct game sign-in.
  const gameImport = !!game;
  const [view, setView] = useState(!gameImport && initialView === 'game' ? 'backups' : initialView);
  const [confirmClear, setConfirmClear] = useState(false), [clearing, setClearing] = useState(false);
  const sync = useCloudSync();
  // The dialog opens on a click, after hydration, so storage can be read for its first render:
  // the remembered sign-in's server, else the site's (the nav's choice, else the account's).
  const [server, setServer] = useState<ServerId>(() => gameImport ? readSavedLogin()?.server ?? siteServerNow() : 'en');

  function onAccount(user: Record<string, any>, pulls: PullRead, from: ServerId, paidPacks: PaidPack[]) {
    if (!game || isResettingBrowserData()) return;
    const { map, aliases, catalogue } = game;
    setResult({ imported: importGameAccount(user, { map, aliases, paidPacks, depotNames: depotNames(catalogue) }, pulls, from), pulls });
  }

  async function forget() {
    if (clearing) return;
    setClearing(true); setNote(null);
    try {
      // Sign out before resetting so a fresh page cannot immediately restore the cloud.
      sync.pause();
      if (sync.remote || !['signed-out', 'unavailable'].includes(sync.status)) {
        const result = await accountClient.signOut();
        if (result.error) throw new NoticeError<AccountKey>({ key: 'note.signOutFailed' });
      }
      // Stop in-flight replay work before deleting its independent IndexedDB archive.
      window.localStorage.setItem('arkpedia:replays-stop', String(Date.now()));
      window.dispatchEvent(new Event('arkpedia:replays-stop'));
      await clearReplays();
      resetBrowserData();
    } catch (error) {
      await sync.resume();
      setNote(error instanceof DOMException ? { key: 'note.clearBlocked' } : accountNotice(error, 'note.clearFailed')); setClearing(false);
    }
  }

  function restore(backup: ParsedBackup) {
    if (isResettingBrowserData()) return;
    try {
      applyBackup(backup);
    } catch {
      setNote({ key: 'note.restoreFailed' });
      return;
    }
    // In place, with no reload: a new document would end the music. applyBackup tells
    // everything open here, the app shell's player included, through each store's event,
    // and every other page reads its stores when it opens (lib/account/backup.ts).
    const what = backup.stores.map(storeLabel);
    const date = backup.savedAt?.slice(0, 10);
    setNote(what.length ? { key: date ? 'note.restoredFrom' : 'note.restored', params: { stores: what.join(text('store.join')), date: date ?? '' } }
      : { key: date ? 'note.restoredNothingFrom' : 'note.restoredNothing', params: { date: date ?? '' } });
  }
  function applyText(input: string, source: string) {
    if (isResettingBrowserData()) return;
    const file = readImportFile(input, game?.aliases ?? null);
    if (file.kind === 'refused') {
      const reason = 'text' in file.reason ? file.reason.text : text(`refused.${file.reason.kind}`, 'megabytes' in file.reason ? { megabytes: file.reason.megabytes } : {});
      setNote({ key: 'note.refused', params: { reason, source } }); return;
    }
    if (file.kind === 'backup') { restore(file.backup); return; }
    if (!game) return;
    if (file.kind === 'pull-plan') {
      /* The file's resources and ticks stand over the current account import's: marked as
         already filled from it (walletFrom, ticksFrom), and the ticks go to their own store
         (lib/pulls/pastProgress.ts), which the Pull Planner and the OP Tracker read. */
      const at = storedAccount()?.importedAt ?? '';
      const plan: SavedPullPlan = { ...file.plan, ...(at ? { walletFrom: at, ticksFrom: at } : {}) };
      window.localStorage.setItem(PULL_PLAN_KEY, JSON.stringify(plan));
      // A plan this build saves carries no ticks; only a file that does replaces the store's.
      if (plan.doneKeys.length || plan.doneEvents.length || plan.annihilationDone) writePastProgress({ doneKeys: plan.doneKeys, doneEvents: plan.doneEvents, annihilationDone: plan.annihilationDone, ticksFrom: plan.ticksFrom ?? '' });
      setNote({ key: 'note.planLoaded', params: { source } });
      return;
    }
    setNote({ text: storePlannerTransfer(file.parsed, depotNames(game.catalogue), transfer, unheld) });
  }

  async function exportAll(): Promise<void> {
    setExporting(true);
    try {
      const { exportDataArchive } = await import('@/lib/account/exportFiles');
      const now = new Date();
      const bytes = exportDataArchive(window.localStorage, now);
      downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `arkpedia-data-${now.toISOString().slice(0, 10)}.zip`);
      setNote({ key: 'note.exported' });
    } catch (error) { setNote(accountNotice(error, 'note.exportFailed')); }
    finally { setExporting(false); }
  }

  return (
    <ImportDialog title={text(confirmClear ? 'dataDialog.clearTitle' : 'dataDialog.title')} className="data-dialog" onClose={() => { if (!clearing) onClose(); }}>
      {confirmClear ? <div className="data-dialog-part">
        <p>{text('dataDialog.clearWhat')}</p>
        <p>{text('dataDialog.clearKept')}</p>
        <div className="data-dialog-acts"><button type="button" className="ghost btn-sm" disabled={clearing} onClick={() => setConfirmClear(false)}>{text('dataDialog.cancel')}</button>
          <button type="button" className="danger" disabled={clearing} onClick={() => void forget()}>{text(clearing ? 'dataDialog.clearing' : 'dataDialog.clear')}</button></div>
        {note && <p role="alert">{notice(note)}</p>}
      </div> : <>
      <Tabs label={text('dataDialog.tabs')} id="data-management" value={view} onChange={setView} options={[
        ...(gameImport ? [{ value: 'game' as const, label: text('dataDialog.tab.game') }] : []), { value: 'backups', label: text('dataDialog.tab.backups') }, { value: 'browser', label: text('dataDialog.tab.browser') },
      ]} />
      <div className="data-dialog-body">
      {gameImport && <section {...tabPanelProps('data-management', 'game')} hidden={view !== 'game'} className="data-dialog-part">
        <div className="account-shortcuts import-copy">
          <span>{text('dataDialog.signInStays')}</span>
          <InfoPopover label={text('dataDialog.aboutLabel')}>
            <p>{text('dataDialog.about1')}</p>
            <p>{text('dataDialog.about2')}</p>
          </InfoPopover>
        </div>
        <p className="import-copy">{text('dataDialog.signsOut')}</p>
        {/* A sign-in is one server's: a code Yostar sent for one is no use on another, so each
            server's sign-in is its own (key). */}
        <SegmentedControl label={text('dataDialog.server')} className="import-server" value={server} onChange={setServer}
          options={SERVER_IDS.map((id) => ({ value: id, label: common(`server.${id}`) }))} />
        <GameSignIn key={server} server={server} idPrefix="data" onAccount={onAccount} />
        {result && (
          <p className="hint import-note" role="status">
            {summarySentences(locale, importedSummary(result.imported, text, locale), trainingSummary(result.imported, text, official.operatorName),
              pullsSummary(result.pulls, text), unheldSummary(result.imported.unknown, unheld))}
          </p>
        )}
      </section>}

      <div {...tabPanelProps('data-management', 'backups')} hidden={view !== 'backups'}>
      <section className="data-dialog-part" aria-labelledby="data-file">
        <h3 id="data-file">{text('dataDialog.fromFile')}</h3>
        <div className="data-dialog-acts">
          <button type="button" className="ghost btn-sm" onClick={async () => {
            const opened = await loadFromFile({ archives: true });
            if (!opened) { setNote({ key: 'note.nothing' }); return; }
            if (opened.tooLarge) { setNote({ key: 'note.tooLarge', params: { name: opened.name } }); return; }
            if (opened.bytes) {
              try { const { parseDataArchive } = await import('@/lib/account/exportFiles'); restore(parseDataArchive(opened.bytes)); }
              catch (error) { setNote(accountNotice(error, 'note.archiveFailed')); }
            } else applyText(opened.text, opened.name);
          }}>{text('dataDialog.importFile')}</button>
        </div>
        <p className="hint">
          {text(gameImport ? 'dataDialog.fileHint' : 'endfield.fileHint')}
        </p>
        <details className="data-dialog-paste">
          <summary>{text('dataDialog.paste')}</summary>
          <textarea className="planner-depot-text" rows={4} aria-label={text('dataDialog.pasteLabel')} placeholder={text('dataDialog.pastePlaceholder')}
            value={pasted} onChange={(event) => { setPasted(event.target.value); setNote(null); }} />
          <div className="data-dialog-acts">
            <button type="button" className="ghost btn-sm" onClick={() => applyText(pasted, text('note.box'))} disabled={!pasted.trim()}>{text('dataDialog.importText')}</button>
            <button type="button" className="ghost btn-sm" onClick={() => { setPasted(formatBackup(window.localStorage)); setNote({ key: 'note.backupReady' }); }}>{text('dataDialog.getBackup')}</button>
          </div>
        </details>
      </section>
      <section className="data-dialog-part" aria-labelledby="data-export">
        <h3 id="data-export">{text('dataDialog.export')}</h3>
        <div className="data-dialog-acts">
          <button type="button" className="primary btn-sm" disabled={exporting} onClick={() => { void exportAll(); }}>{text('dataDialog.exportAll')}</button>
        </div>
        <p className="hint">
          {text('dataDialog.exportHint')}
        </p>
      </section>
      </div>

      <section {...tabPanelProps('data-management', 'browser')} hidden={view !== 'browser'} className="data-dialog-part">
        <h3>{text('dataDialog.device')}</h3>
        <p>{text('dataDialog.deviceAbout')}</p>
        <p className="hint">{text('dataDialog.forgetOnly')}</p>
        <div className="data-dialog-acts"><button type="button" className="danger" onClick={() => setConfirmClear(true)}>{text('dataDialog.clear')}</button></div>
        <p className="hint">{text('dataDialog.cloudElsewhere')}</p>
      </section>

      {note && <p className="hint data-dialog-note" role="status">{notice(note)}</p>}

      </div>
      </>}
    </ImportDialog>
  );
}
