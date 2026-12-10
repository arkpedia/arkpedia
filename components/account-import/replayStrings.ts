import { defineText } from '@/lib/i18n/siteText';

/**
 * The replay download bar every page can show while battle replays download (ReplayDownloadBar).
 * The rest of the feature's text is ACCOUNT_IMPORT_TEXT in ./strings.ts, which joins this part in.
 */
export const ACCOUNT_IMPORT_REPLAY_TEXT = defineText('account-import', 'Game sign-in and import', {
  'replays.title': 'Auto-deploys',
  'replays.pausing': 'Pausing…',
  'replays.pause': 'Pause',
  'replays.barRegion': 'Auto-deploy downloads',
  'replays.retry': 'Retry',
  'replays.resume': 'Resume',
  'replays.details': 'Details',
  'replays.importToResume': 'Import to resume',
  'replays.dismiss': 'Dismiss download status',
});
