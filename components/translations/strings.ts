import { defineText } from '@/lib/i18n/siteText';

export const REPORT_TEXT = defineText('translation-reports', 'Translation reports', {
  'action': 'Report translation',
  'suggestion': 'Suggested translation (optional)',
  'privacy': 'We send a reference to the public passage and your suggestion to the translation team. Leave out personal details.',
  'more': 'How reports are handled',
  'send': 'Send report',
  'sending': 'Sending…',
  'thanks': 'Thank you. The translation team can now review this passage.',
  'changed': 'The text has changed. Reload the page to report the new version.',
  'invalid': 'Check your suggestion and remove any personal details.',
  'wait': 'Too many reports. Please try again later.',
  'failed': 'Could not send the report. Please try again.',
  'confirmed': 'Translation under review',
  'edited': 'Includes edits by Arkpedia',
});
