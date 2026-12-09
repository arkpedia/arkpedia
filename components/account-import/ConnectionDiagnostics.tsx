import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { connectionDiagnostics } from '@/lib/account-import/connectionDiagnostics';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_IMPORT_TEXT } from './strings';

export default function ConnectionDiagnostics() {
  const id = useId();
  const text = useSiteText(ACCOUNT_IMPORT_TEXT);
  const report = useSyncExternalStore(connectionDiagnostics.subscribe, connectionDiagnostics.snapshot, () => '');
  const [copied, setCopied] = useState<'connection.copied' | 'connection.select' | null>(null);
  useEffect(() => { setCopied(null); }, [report]);
  // A failed connection, or an import's beginner-reward summary (lib/account-import/beginnerDiagnostics.ts).
  if (!report || !(report.includes('"failure"') || report.includes('"beginner"'))) return null;
  return <details className="import-diagnostics">
    <summary>{text('connection.title')}</summary>
    <div className="import-diagnostics-body">
    <p className="hint">{text('connection.about')}</p>
    <p className="hint">{text('connection.legend')}</p>
    <div className="data-dialog-acts">
    <button type="button" className="ghost btn-sm" onClick={async () => {
      try { await navigator.clipboard.writeText(report); setCopied('connection.copied'); } catch { setCopied('connection.select'); }
    }}>{text('connection.copy')}</button>
    <span className="hint" role="status">{copied ? text(copied) : ''}</span>
    </div>
    <label className="visually-hidden" htmlFor={id}>{text('connection.report')}</label>
    <textarea className="import-diagnostics-report" id={id} readOnly value={report} rows={7} spellCheck={false} />
    </div>
  </details>;
}
