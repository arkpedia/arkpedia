import { defineText } from '@/lib/i18n/siteText';

/**
 * The two consent prompts every page can show (ExternalMediaPrompt, StatisticsPrompt).
 * The rest of the feature's text is PRIVACY_TEXT in ./strings.ts, which joins this part in.
 */
export const PRIVACY_PROMPT_TEXT = defineText('privacy', 'Privacy and cookies', {
  // The usage-statistics prompt every page shows until the reader chooses.
  'statistics.region': 'Usage statistics choice',
  'statistics.title': 'Help improve Arkpedia?',
  'statistics.close': 'No thanks, close statistics prompt',
  'statistics.body': 'Allow cookieless page-view and loading statistics? Your imported account, pulls and saves are never sent as analytics events.',
  'statistics.allow': 'Allow statistics',
  'statistics.saveFailed': 'This browser could not save your choice. Statistics remain off.',
  // The music and video prompt: on every page until the reader chooses, and as a dialog when a
  // player asks. {provider} is the service that asked (a music host).
  'media.region': 'Music playback choice',
  'media.title': 'Allow music playback?',
  'media.close': 'No thanks, close media prompt',
  'media.dialogTitle': 'Allow external media?',
  'media.youTubeOnly': 'Allow music playback from YouTube? YouTube receives your IP address and may use cookies or storage. Background playback may stop on phones.',
  'media.body': 'Allow YouTube and Monster Siren music and videos? These providers receive connection information, including your IP address, and may use their own cookies or storage.',
  'media.bodyProvider': 'Allow {provider}, YouTube and Monster Siren music and videos? These providers receive connection information, including your IP address, and may use their own cookies or storage.',
  'media.allowExternal': 'Allow external media',
  'media.allowMusic': 'Allow music playback',
  'media.saveFailed': 'This browser could not save your choice. External media remains off.',
  'prompt.noThanks': 'No thanks',
  'prompt.choices': 'Privacy choices',
});
