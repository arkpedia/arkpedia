import { fetchPaidPacks } from '@/lib/pulls/livePacks';
import type { PaidPack } from '@/lib/pulls/paidPacks';
import InfoPopover from '@/components/ui/InfoPopover';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ImportError, readAccount, readNetwork, readPulls, sendCode, signIn, type ImportStep, type Network, type ServerId, type YostarAccount, type ReplaySession } from '@/lib/account-import/yostar';
import { isResettingBrowserData } from '@/lib/account/resetData';
import type { PullRead } from '@/lib/account/pulls';
import { directTransport, networkTransport, relayTransport, retainRelaySession } from '@/lib/account-import/relay';
import { forgetLogin, maskEmail, readSavedLogin, saveLogin, SAVED_LOGIN_KEY, type SavedLogin } from '@/lib/account-import/savedLogin';
import ReplaySync from './ReplaySync';
import { useReplayDownloads } from '@/lib/replays/DownloadProvider';
import { createReplayImport } from '@/lib/replays/import';
import { stageMarkers } from '@/lib/replays/model';
import { REPLAY_LOCK } from '@/lib/replays/queue';
import ConnectionDiagnostics from './ConnectionDiagnostics';
import StageDiagnostics from './StageDiagnostics';
import { stageDiagnostics } from '@/lib/account-import/stageDiagnostics';
import { connectionDiagnostics } from '@/lib/account-import/connectionDiagnostics';
import { beginnerDiagnostics } from '@/lib/account-import/beginnerDiagnostics';
import { useImportDiagnostics } from '@/lib/account-import/importDiagnostics';
import { useCodeCooldown } from '@/lib/account-import/codeCooldown';
import { useFresh } from '@/lib/ui/useFresh';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';
import { NoticeError } from '@/components/community/notice';
import { SaidError } from '@/lib/i18n/said';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { ACCOUNT_IMPORT_TEXT } from './strings';

/*
 * The sign-in with a Yostar email code, and the account it reads (lib/account-import):
 * an email field, a code field and the steps as they run. Used by the Account page's Import /
 * export dialog, for the server it is given. `onAccount` gets the account as the game server sent
 * it, what the Account Center gave of the pull history (a history it could not read is said in the
 * last step and stops nothing), and the server both came from. A successful sign-in is remembered
 * locally only when the reader asks to save it (lib/account-import/savedLogin.ts). Its own
 * server shows Import and Request code until the game stops accepting it; other
 * servers show their own email login.
 */

/* Where a build before 2026-10-02 kept the Yostar login without asking. A login one left behind
   is removed the first time the sign-in is shown; the current saved sign-in has its own key. */
export const LEGACY_LOGIN_KEY = 'arkpediaGameLogin';

/* The steps in order; each is worded as `step.<id>`. */
const STEPS: Exclude<ImportStep, 'send-code'>[] = ['network', 'sign-in', 'game-token', 'game-login', 'account', 'pulls'];

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Why the import stopped: the error itself, worded when shown. `savedKept` adds that a remembered
 *  sign-in was kept. */
type Failure = { step: ImportStep | null; error: unknown; savedKept?: boolean };
type OwnError = 'error.otherTab' | 'error.forgetFailed' | 'error.savedChanged';

export default function GameSignIn({ server, onAccount, idPrefix = 'import' }: {
  server: ServerId;
  /** The account, the pull history and their server, once read. A throw is shown as the last
   *  step's failure. */
  onAccount: (user: Record<string, any>, pulls: PullRead, server: ServerId, packs: PaidPack[]) => void;
  /** Field ids, distinct per use on one page. */
  idPrefix?: string;
}) {
  const text = useSiteText(ACCOUNT_IMPORT_TEXT), common = useSiteText(COMMON_TEXT);
  /** An error in the reader's language: the sign-in's own, a failed step's kind, or text as it came. */
  const word = (error: unknown): string => {
    if (error instanceof NoticeError && 'key' in error.notice) return text(error.notice.key as OwnError);
    if (error instanceof ImportError && error.said) {
      const { kind, params, inner } = error.said;
      return text(`failure.${kind}`, inner ? { ...params, detail: word(inner) } : params);
    }
    if (error instanceof SaidError && error.kind === 'pullsTooLarge') return text('pullsTooLarge');
    return describe(error);
  };
  function failureText({ error, savedKept }: Failure): string {
    if (error instanceof ImportError && error.step === 'game-token' && error.said?.kind === 'http' && error.said.params.status === 400) {
      return savedKept ? text('error.token400Saved', { requestCode: text('saved.requestCode') }) : text('error.token400Fresh');
    }
    return savedKept ? text('error.savedKept', { error: word(error) }) : word(error);
  }
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [retryingCode, setRetryingCode] = useState(false);
  const { secondsLeft, begin: beginCodeRequest, finish: finishCodeRequest } = useCodeCooldown(server);
  const [importBusy, setBusy] = useState(false);
  const downloads = useReplayDownloads();
  const diagnostics = useImportDiagnostics();
  const [testing, setTesting] = useState(false);
  const busy = importBusy || downloads.running || testing;
  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());
  const [step, setStep] = useState<ImportStep | null>(null);
  const [failed, setFailed] = useState<Failure | null>(null);
  const [done, setDone] = useState(false);
  // Why the pull history was not read, when the rest was: its step shows a cross, nothing else does.
  const [pullsFailed, setPullsFailed] = useState<{ error: unknown } | null>(null);
  // DataDialog opens after hydration, so its first render can select the saved path without
  // briefly showing the email form. A token is usable only on the server it was issued for.
  const [saved, setSaved] = useState<SavedLogin | null>(readSavedLogin);
  const savedForServer = saved?.server === server ? saved : null;
  // Off unless the reader asks: a saved sign-in is a login token in this browser (owner, 2026-10-20).
  const [saveSignIn, setSaveSignIn] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const savedImport = useRef<HTMLButtonElement>(null);
  const codeRequest = useRef<HTMLButtonElement>(null);
  const hasSaved = Boolean(savedForServer);
  const previousSaved = useRef(hasSaved);
  useEffect(() => {
    try { window.localStorage?.removeItem(LEGACY_LOGIN_KEY); } catch { /* Nothing was kept. */ }
  }, []);
  useEffect(() => {
    if (busy) return;
    if (previousSaved.current !== hasSaved) {
      previousSaved.current = hasSaved;
      (hasSaved ? savedImport.current : emailInput.current)?.focus();
    } else if (step === 'send-code') {
      (hasSaved ? savedImport.current : codeInput.current)?.focus();
    }
  }, [hasSaved, busy, step]);
  // One device id per visit, as one phone signing in.
  const deviceId = useRef<string | null>(null);
  const flow = () => {
    deviceId.current ??= crypto.randomUUID();
    return { transport: relayTransport, server, deviceId: deviceId.current };
  };
  // Public settings load while the reader types. The website shares these small reads;
  // credentials and account data still go through the browser's encrypted tunnel.
  // One per server: a remembered sign-in may be another server's than the one shown.
  const networks = useRef<Partial<Record<ServerId, Promise<Network>>>>({});
  const [connection, setConnection] = useState<'idle' | 'opening' | 'open' | 'failed'>('idle');
  function connect(from: ServerId = server): Promise<Network> {
    let network = networks.current[from];
    if (!network) {
      setConnection('opening');
      setFailed((current) => (current?.step === 'network' ? null : current));
      network = readNetwork(networkTransport, from);
      networks.current[from] = network;
      network.then(() => setConnection('open'), () => {
        delete networks.current[from];
        setConnection('failed');
        // Background metadata readiness must not turn a successful email into an error.
        // Import and Retry connection report this rejection at their own action boundary.
      });
    }
    return network;
  }

  // A different tab can forget or replace a saved login while the dialog is
  // open. Stop before acting on either one and let the reader check the change.
  function savedLoginChanged() {
    if (!savedForServer) return false;
    const current = readSavedLogin();
    if (current && current.server === savedForServer.server && current.email === savedForServer.email
      && current.deviceId === savedForServer.deviceId && current.uid === savedForServer.uid
      && current.token === savedForServer.token && current.authToken === savedForServer.authToken) return false;
    deviceId.current = null;
    setSaved(current);
    setEmail(''); setCode(''); setCodeSent(false); setDone(false); setStep(null);
    setFailed({ step: null, error: new NoticeError<OwnError>({ key: 'error.savedChanged' }) });
    return true;
  }
  async function requestCode(address: string) {
    if (busy || savedLoginChanged() || !beginCodeRequest()) return;
    setBusy(true);
    setFailed(null);
    setDone(false);
    setCodeSent(false);
    setRetryingCode(false);
    setStep('send-code');
    const releaseRelay = retainRelaySession();
    try {
      // Emailing a code needs only Yostar, including when no sign-in is saved.
      if (savedForServer) deviceId.current = savedForServer.deviceId;
      await sendCode(flow(), address, () => setRetryingCode(true));
      setCodeSent(true);
      if (savedForServer) {
        // Replace the saved login only after a successful, explicitly requested sign-in.
        setEmail(address); setCode(''); setSaveSignIn(true); setSaved(null);
      }
    } catch (error) {
      setFailed({ step: error instanceof ImportError ? error.step : 'send-code', error });
    } finally {
      releaseRelay();
      finishCodeRequest();
      setRetryingCode(false);
      setBusy(false);
    }
  }

  async function onSendCode(event: FormEvent) {
    event.preventDefault();
    if (validEmail) await requestCode(email.trim());
  }

  /** Steps 3 to 6 with a Yostar login on `from`, then the account and the pulls to the caller. */
  async function read(yostar: YostarAccount, device: string, signedInAs: string, from: ServerId) {
    const perform = async () => {
      downloads.install(null);
      // Other tabs must retire a paused continuation when this game session changes.
      if (process.env.ARKPEDIA_CLOUD_ACCOUNTS === '1') {
        try { window.localStorage.setItem('arkpedia:replays-stop', String(Date.now())); } catch { /* Storage restrictions must not break a normal game import. */ }
      }
      let replaySession: ReplaySession | undefined;
      // The report's beginner summary is this import's, never an earlier one's.
      connectionDiagnostics.setBeginner(null);
      let catalogue: ReturnType<typeof fetchPaidPacks> | undefined;
      const offers = () => catalogue ??= fetchPaidPacks();
      const user = await readAccount({ primeOffers: from === 'en' ? offers : undefined, transport: relayTransport, direct: directTransport, deviceId: device, network: await connect(from), onStep: setStep, readFriendSlots: true, eventShops: async () => {
        const response = await fetch(`/api/account-import/event-shops?server=${from}`, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) return [];
        const data = await response.json();
        return Array.isArray(data.shops) ? data.shops : [];
      }, readWelcomeMail: from === 'en', ...(process.env.ARKPEDIA_CLOUD_ACCOUNTS === '1' ? { onReplaySession: (session: ReplaySession) => { replaySession = session; } } : {}) }, yostar);
      // Public IDs only. Match them locally to the existing syncData response.
      if (from === 'en' && ((user.shop?.GP && typeof user.shop.GP === 'object')
        || Number(user.status?.monthlySubscriptionEndTime) > Date.now() / 1000)) void offers();
      stageDiagnostics.capture(user, from);
      connectionDiagnostics.setBeginner(beginnerDiagnostics(user));
      setStep('pulls');
      let pulls: PullRead, pullsError: { error: unknown } | null = null;
      try {
        pulls = { rows: await readPulls(relayTransport, from, signedInAs, yostar), error: null };
      } catch (error) {
        pulls = { rows: null, error: describe(error) };
        pullsError = { error };
      }
      setPullsFailed(pullsError);
      const packs = await catalogue;
      if (isResettingBrowserData()) return;
      onAccount(user, pulls, from, packs ?? []);
      if (replaySession) downloads.install(createReplayImport(replaySession, stageMarkers(user), from));
      setDone(true);
      setStep(null);
    };
    if (process.env.ARKPEDIA_CLOUD_ACCOUNTS === '1' && navigator.locks) {
      await navigator.locks.request(REPLAY_LOCK,{ifAvailable:true},async lock=>{if(!lock)throw new NoticeError<OwnError>({key:'error.otherTab'});await perform();});
    } else await perform();
    // Start only after the import lock has been released. The provider owns the job,
    // so it continues if this dialog closes or the reader navigates within the site.
    void downloads.run({afterImport:true});
  }

  async function onImport(event: FormEvent) {
    event.preventDefault();
    if (busy || !validEmail || !code.trim()) return;
    setBusy(true);
    setFailed(null);
    setPullsFailed(null);
    setDone(false);
    setStep('sign-in');
    const releaseRelay = retainRelaySession();
    try {
      await connect();
      const yostar = await signIn(flow(), email.trim(), code.trim());
      await read(yostar, flow().deviceId, email.trim(), server);
      if (isResettingBrowserData()) return;
      // Save only after the import works, and only when asked. Not asking clears any older saved login too.
      if (saveSignIn) {
        const login: SavedLogin = { server, email: email.trim(), ...yostar, deviceId: flow().deviceId };
        saveLogin(login);
        setSaved(readSavedLogin());
      } else {
        forgetLogin();
        setSaved(null);
      }
      // The code is spent; the email stays for the next import's code.
      setCode('');
      setCodeSent(false);
    } catch (error) {
      setFailed({ step: error instanceof ImportError ? error.step : 'account', error });
    } finally {
      releaseRelay();
      setBusy(false);
    }
  }

  /** The remembered sign-in, straight to the game: no code, the device id it was issued to. */
  async function onSavedImport() {
    if (busy || !savedForServer || savedLoginChanged()) return;
    setBusy(true);
    setFailed(null);
    setPullsFailed(null);
    setDone(false);
    setStep('game-token');
    deviceId.current = savedForServer.deviceId;
    const releaseRelay = retainRelaySession();
    try {
      await read(savedForServer, savedForServer.deviceId, savedForServer.email, savedForServer.server);
    } catch (error) {
      const at = error instanceof ImportError ? error.step : 'account';
      // A failed request does not establish that the saved credential expired.
      // Keep it through network, version, provider and account-read failures.
      setFailed({ step: at, error, savedKept: true });
    } finally {
      releaseRelay();
      setBusy(false);
    }
  }

  const steps = savedForServer ? STEPS.filter(entry => entry !== 'sign-in') : STEPS;
  const stepIndex = steps.findIndex((entry) => entry === (failed?.step ?? step));
  const stateOf = (index: number) => {
    if (done) return steps[index] === 'pulls' && pullsFailed ? 'failed' : 'done';
    if (failed && index === stepIndex) return 'failed';
    // Server settings are their own step, read before anything else runs.
    if (index === 0) return connection === 'open' ? 'done' : connection === 'opening' ? 'running' : 'waiting';
    if (stepIndex > index) return 'done';
    return busy && index === stepIndex ? 'running' : 'waiting';
  };

  /* While the import runs it reads as a terminal log (styles/core/motion.css): a step that
     starts prints its label, its mark blinks while it runs, a finished one stamps its tick
     and a failed one flashes. Only a step that has just changed is marked, and the mark comes
     off once it has played, so the Import tab shown again (its panel stays mounted, hidden)
     replays nothing; nor does the fold the steps go under once the import is done. */
  const stepTurn = useFresh(Object.fromEntries(steps.map((entry, index) => [entry, stateOf(index)])), true, 700);
  const progressSteps = (
    <ol className="import-steps" aria-live="polite" data-import-live={done ? undefined : ''}>
      {steps.map((entry, index) => {
        const state = stateOf(index);
        return (
          <li key={entry} className={`import-step import-step-${state}`} data-import-turn={stepTurn.mark(entry)}>
            <span className="import-step-mark" aria-hidden="true">{state === 'done' ? '✓' : state === 'failed' ? '✕' : state === 'running' ? '…' : '·'}</span>
            <span data-import-label="">{text(`step.${entry}`)}</span>
          </li>
        );
      })}
    </ol>
  );

  const forgetButton = <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => {
    if (savedLoginChanged()) return;
    try { window.localStorage.removeItem(SAVED_LOGIN_KEY); }
    catch { setFailed({ step: null, error: new NoticeError<OwnError>({ key: 'error.forgetFailed' }) }); return; }
    downloads.install(null);
    setSaved(null); setEmail(''); setCode(''); setCodeSent(false); setDone(false); setStep(null); setFailed(null);
  }}>{text('saved.forget')}</button>;
  return (
    <>
      {savedForServer ? (
        <div className="import-saved">
          <span className="hint import-saved-identity">{withSlots(text('saved.identity', { email: slot('email'), server: common(`server.${savedForServer.server}`) }), { email: <b>{maskEmail(savedForServer.email)}</b> })}</span>
          <button ref={savedImport} type="button" className="primary btn-sm" onClick={onSavedImport} disabled={busy}>{text('saved.import')}</button>
          <button ref={codeRequest} type="button" className="ghost btn-sm" onClick={() => requestCode(savedForServer.email)} disabled={busy || secondsLeft > 0}>{text('saved.requestCode')}</button>
          {forgetButton}
          {codeSent && <p className="hint import-sent" role="status">{text('saved.sent')}</p>}
        </div>
      ) : (
        <>
          <div className="import-yostar">
            <div className="account-shortcuts import-email-help">
              <p>{text('email.help')}</p>
              <InfoPopover label={text('email.whichLabel')}>
                <p>{text('email.which1', { settings: text('email.settings') })}</p>
                <p>{text('email.which2')}</p>
              </InfoPopover>
            </div>
          </div>
          <div className="import-forms">
            <form className="import-row" onSubmit={onSendCode}>
              <label className="visually-hidden" htmlFor={`${idPrefix}-email`}>{text('email.label')}</label>
              <input
                ref={emailInput}
                id={`${idPrefix}-email`}
                type="text"
                inputMode="email"
                autoComplete="email"
                placeholder={text('email.label')}
                value={email}
                onChange={(event) => { setEmail(event.target.value); setCodeSent(false); }}
                onFocus={() => { connect().catch(() => {}); }}
                disabled={busy}
                required
              />
              <button ref={codeRequest} type="submit" className="primary btn-sm" disabled={busy || !validEmail || secondsLeft > 0}>
                {codeSent ? text('email.sendAgain') : text('email.send')}
              </button>
            </form>
            {codeSent && <p className="hint import-sent">{text('email.sent')}</p>}
            <form className="import-row" onSubmit={onImport}>
              <label className="visually-hidden" htmlFor={`${idPrefix}-code`}>{text('code.label')}</label>
              <input
                ref={codeInput}
                id={`${idPrefix}-code`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder={text('code.label')}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                disabled={busy}
                required
              />
              <button type="submit" className="primary btn-sm" disabled={busy || !validEmail || !code.trim()}>{text('code.import')}</button>
            </form>
            <div className="account-shortcuts import-remember-row"><label className="check import-remember">
              <input type="checkbox" checked={saveSignIn} onChange={(event) => setSaveSignIn(event.target.checked)} disabled={busy} />
              {text('remember.label')}
            </label><InfoPopover label={text('remember.aboutLabel')}><p>{text('remember.about1')}</p><p>{text('remember.about2')}</p></InfoPopover></div>
          </div>
        </>
      )}

      {retryingCode && <p className="hint import-note" role="status">{text('retrying')}</p>}
      {!busy && secondsLeft > 0 && <p className="hint import-note" aria-live="off">{text('cooldown', { seconds: secondsLeft })}</p>}

      {step !== 'send-code' && (importBusy || done || !!failed?.step || step !== null) && (
        (done ? <details><summary>{text('steps')}</summary>{progressSteps}</details> : progressSteps)
      )}
      {failed && <p className="import-error" role="alert">{failureText(failed)}</p>}
      {diagnostics && <ConnectionDiagnostics server={server} busy={busy || connection === 'opening'} onTesting={setTesting} />}
      {process.env.ARKPEDIA_CLOUD_ACCOUNTS === '1' && <ReplaySync busy={importBusy || testing} />}
      <StageDiagnostics server={server} busy={busy} />
      {failed?.step === 'network' && <button type="button" className="ghost btn-sm" disabled={busy || connection === 'opening'} onClick={() => { connect().catch(error => setFailed({ step: 'network', error })); }}>{text('retryConnection')}</button>}
      {done && pullsFailed && <p className="hint import-note">{text('pullsFailed', { error: word(pullsFailed.error) })}</p>}
    </>
  );
}
