import { defineText } from '@/lib/i18n/siteText';

/**
 * /world and its feeds (/world/videos, /world/twitch, /world/youtube-live). A creator's,
 * channel's, server's or campaign's name and a video's title come from records.
 */
export const WORLD_TEXT = defineText('world', 'World', {
  'page.title': 'World',
  'page.description': 'Arknights community events, streams, videos and projects from around the world.',
  'page.eyebrow': 'Rhodes Island // Around the world',
  'page.heading': 'World',
  'page.sub': 'Events, creators and communities.',
  'page.sections': 'World sections',
  // lib/community/worldDirectory.ts WORLD_CATEGORIES keeps the English by value.
  'section.offline': 'Offline Events',
  'section.web': 'Web Events',
  'section.youtube': 'YouTube',
  'section.twitch': 'Twitch',
  'section.discord': 'Discord',
  'section.cosplay': 'Cosplayers',
  'section.art': 'Fan-artists',
  'section.music': 'Fan Musicians',
  'offline.country': 'Event country',
  'offline.allCountries': 'All countries',
  'web.art': '{name} event art',
  'web.region': '{name} ({code})',
  'web.social': 'Social',
  'web.closes': 'Closes at {time}',
  'web.none': 'No web events listed right now.',
  'youtube.all': 'All videos',
  'youtube.search': 'Search videos or creators',
  'youtube.searchPlaceholder': 'Video or creator',
  'youtube.creators': 'Content creators',
  'twitch.all': 'All streams',
  'twitch.checking': 'Checking live streams…',
  'twitch.none': 'No one’s live on Twitch right now.',
  'live.unavailableNote': 'We can’t check who is live at the moment.',
  'creators.search': 'Search creators or characters',
  'creators.searchPlaceholder': 'Creator or character',
  'creators.none': 'No creators listed yet.',
  'creators.noneMatching': 'No matching creators listed yet.',

  // /world/videos.
  'videos.title': 'Videos',
  'videos.description': 'The latest Arknights videos from official and community YouTube channels.',
  'videos.heading': 'Videos',
  'videos.sub': '{count} {count, plural, one {video} other {videos}} from the configured channels.',

  // /world/twitch.
  'twitchPage.title': 'Live on Twitch',
  'twitchPage.description': 'Arknights streams live on Twitch right now.',
  'twitchPage.heading': 'Live on Twitch',
  'twitchPage.checking': 'Checking live Arknights streams…',
  'twitchPage.live': '{count} {count, plural, one {stream} other {streams}} live right now in the Arknights category.',
  'twitchPage.fallback': 'Arknights streams from the community.',
  'twitchPage.none': 'No streams live right now',
  'live.unavailable': 'Live feed unavailable',
  'twitchPage.browse': 'Browse Arknights on Twitch',

  // Endfield community.
  'endfield.title': 'Community',
  'endfield.eyebrow': 'Endfield // Creators',
  'endfield.description': 'Watch live Arknights: Endfield streams on Twitch and find recent YouTube videos from Endfield creators.',
  'endfield.twitch': 'Browse Twitch',
  'endfield.videos': 'YouTube videos',
  'endfield.creator': 'Creator',
  'endfield.all': 'All creators',
  'endfield.browse': 'Search YouTube',
  'endfield.loading': 'Checking for new videos…',
  'endfield.unavailable': 'YouTube videos are unavailable right now.',
  'endfield.empty': 'No recent Endfield videos.',
  'endfield.noResults': 'No matching videos or creators.',

  // /world/youtube-live.
  'youtubeLive.title': 'Live on YouTube',
  'youtubeLive.description': 'Arknights streams live on YouTube right now.',
  'youtubeLive.heading': 'Live on YouTube',
  'youtubeLive.live': '{count} {count, plural, one {channel} other {channels}} live right now.',
  'youtubeLive.fallback': 'Arknights livestreams from the community.',
  'youtubeLive.none': 'No channels live right now',
  'youtubeLive.browse': 'Browse community videos',
});
