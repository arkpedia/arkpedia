import { defineText } from '@/lib/i18n/siteText';

/**
 * The site's own news: the first-visit invitation to the Intro, the notice of a major update and
 * the What's new page. What an update or a changelog entry says is the owner's writing, shown as
 * it was published.
 */
export const SITE_UPDATES_TEXT = defineText('site-updates', 'Site updates', {
  'notice.all': 'All updates',
  'notice.gotIt': 'Got it',
  // An update's picture: {alt} is the picture's own description.
  'content.openImage': 'Open full-size image. {alt}',
  'content.desktop': 'Desktop',
  'content.mobile': 'Mobile',

  'page.title': "What's new",
  'page.description': 'What changed on Arkpedia, release by release.',
  'page.eyebrow': "Rhodes Island // What's new",
  'page.heading': "What's new",
  'page.sub': 'What was added, changed and fixed on Arkpedia, newest first.',
  'kind.added': 'Added',
  'kind.changed': 'Changed',
  'kind.fixed': 'Fixed',
});
