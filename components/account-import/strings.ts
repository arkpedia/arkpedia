import { defineText, joinText } from '@/lib/i18n/siteText';
import { ACCOUNT_IMPORT_REPLAY_TEXT } from './replayStrings';

/**
 * The game sign-in in Import / export: the Yostar email and code, the import's steps and why one
 * failed, the auto-deploy sync and the diagnostics a tester can open.
 *
 * Why a step failed comes from lib/account-import/yostar.ts as a kind (`failure.*`, the same
 * English as IMPORT_FAILURES there); `{detail}` is what a lower layer or the game said and is
 * shown as it came, and so are host names, paths, result codes and stage IDs. The auto-deploy
 * download status and a skipped stage's reason come from lib/replays and are shown as they came.
 * The diagnostic reports a tester copies stay as they are written.
 */
export const ACCOUNT_IMPORT_TEXT = joinText(ACCOUNT_IMPORT_REPLAY_TEXT, defineText('account-import', 'Game sign-in and import', {
  // The steps an import runs (GameSignIn STEPS).
  'step.network': 'Read the game server settings',
  'step.sign-in': 'Sign in with the code',
  'step.game-token': 'Get a game token',
  'step.game-login': 'Log in to the game server',
  'step.account': 'Read the account',
  'step.pulls': 'Read the pull history',
  'steps': 'Import steps',

  // The remembered sign-in.
  'saved.identity': 'Saved on this browser: {email} ({server})',
  'saved.import': 'Import',
  'saved.requestCode': 'Request code',
  'saved.forget': 'Forget Yostar login',
  'saved.sent': 'Yostar has emailed a code to your saved address.',
  // The email and code forms.
  'email.help': 'Use your Arknights account’s Yostar email. A different email creates an empty account.',
  'email.whichLabel': 'Which email should I use?',
  'email.which1': 'Check your linked email in the game under {settings} before importing.',
  'email.settings': 'Settings → Account',
  'email.which2': 'Your Google email is not automatically a Yostar login. If you play with Google, Apple or Facebook only, link an email in the game as its Yostar login, then use that email here.',
  'email.label': 'Yostar email',
  'email.send': 'Send code',
  'email.sendAgain': 'Send again',
  'email.sent': 'Yostar has emailed a code to that address. It arrives within a minute or two.',
  'code.label': 'Code from the email',
  'code.import': 'Import',
  'remember.label': 'Save this sign-in on this browser',
  'remember.aboutLabel': 'About remembering your game sign-in',
  'remember.about1': 'Keeps your game-login email, tokens and device information in this browser so later imports need no emailed code. They never sync to your Arkpedia account or backups.',
  'remember.about2': 'Leave this off on a shared device. Remove a saved sign-in with Forget Yostar login.',
  'retrying': 'Connection failed. Retrying once…',
  'cooldown': 'Request another code in {seconds}s.',
  'retryConnection': 'Retry connection',
  // The import's pull history is past what a browser keeps (lib/account/pulls.ts mergePulls).
  'pullsTooLarge': 'Pull history is too large for this browser import. Export a backup; the existing archive has not been replaced.',
  'pullsFailed': 'The pull history could not be read ({error}). Everything else was imported.',

  // Why the import stopped, said by the sign-in itself.
  'error.otherTab': 'Another tab is importing game data. Wait for it to finish.',
  'error.forgetFailed': 'This browser could not forget the saved Yostar login. Check its site-data settings and try again.',
  'error.savedKept': '{error} Your saved sign-in has been kept. Try Import again, or request a new code to replace it.',
  'error.token400Saved': 'The game server rejected the request (HTTP 400). Your saved sign-in is still here. If this happens again, select “{requestCode}” to sign in again.',
  'error.token400Fresh': 'The game server rejected the request after Yostar sign-in (HTTP 400). Check the selected server and try again later.',
  'error.savedChanged': 'The saved sign-in changed in another tab. Check the account shown before continuing.',
  // Why a step failed (lib/account-import/yostar.ts IMPORT_FAILURES, the same English).
  'failure.codeLimit': 'Yostar is limiting email-code requests. Please wait at least 1 minute before trying again; Yostar may need longer. You can still try a code already received for this account and server.',
  'failure.unreachable': 'could not reach {host}: {detail}',
  'failure.http': '{host} answered HTTP {status}',
  'failure.refused': 'Yostar refused {path}: {detail}',
  'failure.refusedCode': 'Yostar refused {path}: code {code}',
  'failure.connection': 'Could not connect to Yostar. Please wait 1 minute and try again. (Connection error {code}.)',
  'failure.unconfirmed': 'The code request could not be confirmed. Check your email before requesting another code, and wait at least 1 minute before trying again. ({detail})',
  'failure.noToken': 'Yostar accepted the code but sent no token',
  'failure.noAccount': 'Yostar signed in but sent no account',
  'failure.serverList': 'the game\'s server list could not be read: {detail}',
  'failure.tokenRefused': 'the game refused the Yostar sign-in (result {result})',
  'failure.version': 'the game\'s version could not be read: {detail}',
  'failure.loginRefused': 'the game server refused the login (result {result})',
  'failure.noUser': 'the game server sent no account (result {result})',
  'failure.centerUnreachable': 'could not reach the Account Center: {detail}',
  'failure.centerHttp': 'the Account Center answered HTTP {status}',
  'failure.centerNoSession': 'the Account Center did not sign in (no session)',
  'failure.pullsUnreadable': 'the pull history could not be read: {detail}',
  'failure.pullsHttp': 'the Account Center answered HTTP {status} for the pull history',
  'failure.pullsMissing': 'the Account Center sent no pull history',

  // Auto-deploy sync (ReplaySync) and its bar under the header (ReplayDownloadBar).
  'replays.region': 'Auto-deploy sync',
  'replays.howLabel': 'How auto-deploy sync works',
  'replays.how1': 'When checked, a successful import automatically downloads missing or changed auto-deploys and saves them to this browser and your Arkpedia account. Uncheck it to import without starting downloads.',
  'replays.how2': 'Downloads are paced across Arkpedia, with at least three seconds between game requests from this browser. Use Pause to stop. The current game session stays in memory even when you do not save your login. After reloading or reopening Arkpedia, import again to resume; without a remembered login, request a new email code. Completed downloads stay saved.',
  'replays.how3': 'Stage counters are change hints. Only missing or changed stages are checked, but ordinary play may trigger a recheck.',
  'replays.how4': 'Disabling imported-data saving deletes cloud auto-deploys. Export separately; standard browser backups exclude them.',
  'replays.how5': 'Limits: 32 MiB / 3,000 auto-deploys per archive, 512 KB per replay.',
  'replays.summary': '{server} · {available} available · {saved} saved in this browser',
  'replays.notYet': 'Downloads start after a successful import when selected below.',
  'replays.include': 'Include auto-deploys and save to my account',
  'replays.ineligible': 'Account saving needs sign-in and imported-game-data saving enabled.',
  'replays.refresh': 'Refresh auto-deploy',
  'replays.sync': 'Sync auto-deploys',
  'replays.export': 'Export auto-deploys',
  'replays.exportFailed': 'Could not export saved auto-deploys.',
  'replays.background': 'Downloads continue with this popup closed while you browse Arkpedia in this tab. Reloading or leaving stops them.',
  'replays.oneStage': 'Refresh one stage',
  'replays.stageId': 'Stage ID',
  'replays.stageIdLabel': 'Auto-deploy stage ID',
  'replays.allStages': 'Leave empty to check all stages.',
  'replays.skipped': 'Skipped stages ({count})',
  'replays.skippedAbout': 'These replays were not saved. Existing copies are unchanged. Sync retries them.',

  // The stage metadata test (StageDiagnostics), shown only where testing is on.
  'stageTest.title': 'Stage metadata test',
  'stageTest.about': 'Captures stage IDs, field names and numeric change markers from your next import. No login details, extra game requests or uploads. Captures disappear on reload.',
  'stageTest.cancel': 'Cancel capture',
  'stageTest.capture': 'Capture next import',
  'stageTest.clear': 'Clear captures',
  'stageTest.ready': 'Ready for one import. Do not refresh this tab.',
  'stageTest.otherServer': 'Capture is armed for another server.',
  'stageTest.saved': '{count} of 3 captures saved in this tab.',
  'stageTest.off': 'Capture is off.',
  'stageTest.report': 'Stage metadata report',

  // Connection diagnostics (ConnectionDiagnostics), after a failed connection or an import.
  'connection.test': 'Test connection',
  'connection.testing': 'Testing connection…',
  'connection.success': 'The game server settings loaded through the import relay. Sign-in wasn’t tested.',
  'connection.failed': 'Couldn’t read the game server settings through the import relay.',
  'connection.probeHint': 'Checks the import relay without sending account details.',
  'connection.title': 'Connection diagnostics',
  'connection.about': 'Stays in this page until reload. Contains connection results and, after an import, how many of each reward record the save has (missions, sign-ins, beginner rewards): no login details, names, IDs or dates. Nothing is uploaded.',
  'connection.legend': 'browser-to-relay: the relay connection failed or closed. relay-to-upstream: the relay reported an upstream failure. relay-policy: the relay refused a stream. tls: encrypted connection setup failed. unknown: the failed connection could not be identified.',
  'connection.copy': 'Copy diagnostics',
  'connection.copied': 'Copied',
  'connection.select': 'Select the report below to copy it.',
  'connection.report': 'Diagnostic report',
}));
