import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { connectionDiagnostics } from '@/lib/account-import/connectionDiagnostics';
import { relayTransport, retainRelaySession } from '@/lib/account-import/relay';
import { probeSettings, type ServerId } from '@/lib/account-import/yostar';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_IMPORT_TEXT } from './strings';

export default function ConnectionDiagnostics({ server, busy, onTesting }: {
  server: ServerId; busy: boolean; onTesting: (testing: boolean) => void;
}) {
  const id = useId();
  const text = useSiteText(ACCOUNT_IMPORT_TEXT);
  const [result, setResult] = useState<'testing' | 'success' | 'failed' | null>(null);
  const running = useRef<AbortController | null>(null);
  // GameSignIn is keyed by server. Close/switch cancels only this public GET.
  useEffect(() => () => {
    const check = running.current;
    running.current = null;
    check?.abort();
  }, []);
  async function testConnection() {
    if (busy || running.current) return;
    const check = new AbortController();
    running.current = check;
    setResult('testing');
    onTesting(true);
    const release = retainRelaySession();
    const timer = window.setTimeout(() => check.abort(), 30_000);
    try {
      // Also bound the UI if the WASM module has not finished loading.
      const cancelled = new Promise<never>((_, reject) => {
        check.signal.addEventListener('abort', () => reject(check.signal.reason), { once: true });
      });
      await Promise.race([probeSettings(relayTransport, server, check.signal), cancelled]);
      if (running.current === check) setResult('success');
    } catch {
      if (running.current === check) setResult('failed');
    } finally {
      window.clearTimeout(timer);
      release();
      if (running.current === check) {
        running.current = null;
        onTesting(false);
      }
    }
  }
  const report = useSyncExternalStore(connectionDiagnostics.subscribe,
    result ? connectionDiagnostics.snapshot : connectionDiagnostics.problemSnapshot, () => '');
  const [copied, setCopied] = useState<'connection.copied' | 'connection.select' | null>(null);
  useEffect(() => { setCopied(null); }, [report]);
  return <>
    <div className="data-dialog-acts">
      <button type="button" className="ghost btn-sm" disabled={busy} onClick={testConnection}>
        {text(result === 'testing' ? 'connection.testing' : 'connection.test')}
      </button>
      <span className="hint" aria-live="polite">{text(result === 'success' ? 'connection.success' : result === 'failed' ? 'connection.failed' : 'connection.probeHint')}</span>
    </div>
    {report && <details className="import-diagnostics">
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
    </details>}
  </>;
}
