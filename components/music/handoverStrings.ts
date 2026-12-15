import { defineText } from '@/lib/i18n/siteText';

/**
 * Carrying a reader's music lists from Arkpedia Endfield to the one Sound Archive
 * (lib/music/musicHandover.ts): the Endfield site's music pages, which send the reader on
 * (endfield/components/MusicHandoverPage.tsx), and the question the Sound Archive asks on arrival
 * (components/music/MusicArrival.tsx). Its own part, so the Endfield page reads only these.
 * MUSIC_TEXT in ./strings.ts joins it in. "Arkpedia Endfield" and "Sound Archive" are names.
 */
export const MUSIC_HANDOVER_TEXT = defineText('music', 'Music player', {
  // The Endfield site's /music and /music/discover.
  'handover.eyebrow': 'Endfield // Sound Archive',
  'handover.pageTitle': 'Music',
  'handover.moving': 'Music for both games now plays in Arkpedia’s Sound Archive. Taking you there…',
  'handover.open': 'Open the Sound Archive',
  'handover.tooLarge': 'Your playlists from this site are too large to carry over in a link. Download them, then choose Import in the Sound Archive’s Playlists.',
  'handover.download': 'Download playlists',
  // The Sound Archive's question when they arrive with lists it does not have yet.
  'handover.title': 'Your Endfield music',
  'handover.askBoth': 'Add {playlists, plural, one {# playlist} other {# playlists}} and {favourites, plural, one {# favourite} other {# favourites}} from Arkpedia Endfield?',
  'handover.askPlaylists': 'Add {count, plural, one {# playlist} other {# playlists}} from Arkpedia Endfield?',
  'handover.askFavourites': 'Add {count, plural, one {# favourite} other {# favourites}} from Arkpedia Endfield?',
  'handover.about': 'You saved them on the Endfield site, whose music now plays here. Nothing you have here changes, and songs this archive doesn’t have are left out.',
  'handover.add': 'Add',
  'handover.notNow': 'Not now',
  // When they and the reader's own lists together are over the playlist limits.
  'handover.overLimit': 'Your Endfield playlists don’t fit beside the ones here: Playlists holds up to 200 playlists and 50,000 songs in all. Download them, make room, then choose Import playlists in Playlists.',
  'handover.close': 'Close',
});
