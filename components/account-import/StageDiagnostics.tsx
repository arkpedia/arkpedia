import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { stageDiagnostics, stageDiagnosticsAvailable } from '@/lib/account-import/stageDiagnostics';
import type { ServerId } from '@/lib/account-import/yostar';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_IMPORT_TEXT } from './strings';

export default function StageDiagnostics({ server, busy }: { server: ServerId; busy: boolean }) {
  const id = useId();
  const text = useSiteText(ACCOUNT_IMPORT_TEXT);
  const [enabled, setEnabled] = useState(false);
  const state = useSyncExternalStore(stageDiagnostics.subscribe, stageDiagnostics.snapshot, stageDiagnostics.snapshot);
  useEffect(() => { setEnabled(stageDiagnosticsAvailable(window.location.hostname, window.location.search)); }, []);
  if (!enabled) return null;
  return <details className="import-diagnostics" open>
    <summary>{text('stageTest.title')}</summary>
    <div className="import-diagnostics-body">
      <p className="hint">{text('stageTest.about')}</p>
      <div className="data-dialog-acts">
        <button type="button" className="ghost btn-sm" disabled={busy || state.count >= 3} onClick={() => state.armed ? stageDiagnostics.cancel() : stageDiagnostics.arm(server)}>{state.armed ? text('stageTest.cancel') : text('stageTest.capture')}</button>
        {(state.count > 0 || state.armed) && <button type="button" className="ghost btn-sm" disabled={busy} onClick={stageDiagnostics.clear}>{text('stageTest.clear')}</button>}
      </div>
      <p className="hint" role="status">{state.armed === server ? text('stageTest.ready') : state.armed ? text('stageTest.otherServer') : state.count ? text('stageTest.saved', { count: state.count }) : text('stageTest.off')}</p>
      {state.report && <>
        <label htmlFor={id}>{text('stageTest.report')}</label>
        <textarea className="import-diagnostics-report" id={id} readOnly value={state.report} rows={7} spellCheck={false} />
      </>}
    </div>
  </details>;
}
