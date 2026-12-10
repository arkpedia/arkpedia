import { defineText } from '@/lib/i18n/siteText';

/**
 * The site's own news: the first-visit invitation to the Intro, the notice of a major update and
 * the What's new page. What an update or a changelog entry says is the owner's writing, shown as
 * it was published.
 */
export const SITE_UPDATES_TEXT = defineText('site-updates', 'Site updates', {
  'invite.title': 'Welcome to Arkpedia',
  'invite.body': 'Take a quick tour of the database, planning tools, and event schedule. You can open Intro again from the About menu.',
  'invite.skip': 'Skip for now',
  'invite.start': 'Start Intro',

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
  'page.filterLabel': 'Filter updates by type',
  'page.filterAll': 'All',
  'page.summary': '{days, plural, one {# release day} other {# release days}} · {updates, plural, one {# update} other {# updates}}',
  'page.dayCount.added': '{count} added',
  'page.dayCount.changed': '{count} changed',
  'page.dayCount.fixed': '{count} fixed',
});
