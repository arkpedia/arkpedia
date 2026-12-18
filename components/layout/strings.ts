import { defineText } from '@/lib/i18n/siteText';

/** The text of the site's frame: the header, its Settings and account menus, the server
 *  clock, the theme switch, the phone menu and the search pop-up. */
export const CHROME_TEXT = defineText('chrome', 'Header, menus and search', {
  'skip': 'Skip to content',
  'clearing': 'Clearing saved data…',
  'new': 'New',
  // The sponsored slot beside a page's title and in the phone menu.
  'sponsor.tag': 'Ad',
  'sponsor.region': 'Sponsored: {sponsor}',
  'sponsor.link': '{alt} (sponsored link to {sponsor}, opens in a new tab)',
  'sponsor.own': 'From Arkpedia',
  // In the slot's box when the artwork does not load (a content blocker, a failed request).
  'sponsor.fallback': 'Arkpedia is supported by {sponsor}',
  'home': 'Arkpedia home',
  'menu.open': 'Open navigation menu',
  'menu.dialog': 'Site navigation',
  // The phone's bar: the landmark a screen reader lists.
  'bar.label': 'Site',
  // The Arknights subtitle brings Endministrator (Arknights: Endfield's lead) out from behind
  // the wordmark, as a link to the Endfield edition of the site.
  'edition.labelTitle': 'Arkpedia is in beta. Press to meet Arkpedia Endfield',
  'edition.bubble': 'Endfield?',
  'edition.go': 'Switch to Arkpedia Endfield',
  'edition.mascot': 'Endministrator',

  'settings.title': 'Settings',
  'settings.transfer': 'Import / export',
  'settings.account': 'Account settings',
  'settings.privacy': 'Privacy choices',
  'settings.admin': 'Admin dashboard',
  'settings.appearance': 'Appearance',
  'settings.audio': 'Audio',
  'settings.server': 'Game server',
  'settings.language': 'Language',
  'settings.languagePreview': '{language} (preview)',
  // Under the game server's choices: the chosen server's clock, its daily reset and when that
  // reset falls in the reader's own time zone.
  'settings.serverTime': 'Server time',
  'settings.dailyReset': 'Daily reset',
  'settings.localReset': 'Next reset (local)',
  'settings.data': 'Account and data',
  'audio.eventMusic': 'Event Music',
  'audio.eventMusicHelp': 'Original entrance effects and event lobby music. Your personal music pauses during events and resumes when you leave.',
  'audio.eventMusicBlocked': 'Allow external media in Privacy choices first.',
  'audio.playEventMusic': 'Play event music',
  'audio.waves': 'Use original visualizer waves',

  'account.mine': 'My account',
  'account.login': 'Log in',
  'account.guest': 'My profile',
  'account.profile': 'Profile',
  'account.pulls': 'Pull history',
  'account.operators': 'Operators',
  'account.skins': 'Skins',
  'account.following': 'Following',

  'theme.toggle': 'Toggle theme',
  'theme.toDark': 'Switch to dark mode',
  'theme.toLight': 'Switch to light mode',

  'clock.label': 'Server Time',
  'clock.labelShort': 'SVR',
  'clock.reset': '{server} Reset',
  'clock.resetShort': '{server} RST',
  'clock.resetTitle': '{server} daily reset at {hour}:00 server time ({offset})',
  'clock.switch': '{server} server. Switch the site to {next}',
  'clock.switchTitle': 'Showing {server} times. Click for {next}',

  'search.title': 'Search Arkpedia',
  'search.shortcut': 'Search Arkpedia ({key}+K)',
  'search.placeholder': 'Operators, stage codes, events, enemies, songs, creators…',
  'search.all': 'All {count} results for “{query}”',
  'search.results': 'Search results',
  'search.unavailable': 'Search is unavailable right now.',
  'search.loading': 'Loading search…',
  'search.empty': 'Nothing found.',
  'search.close': 'Close search',
  'search.cancel': 'Cancel',
  'search.hint': 'Try an operator, a stage code like 1-7, an event, an enemy, a song or a YouTube or Twitch creator.',
  'search.keyMove': 'Move',
  'search.keyOpen': 'Open',
  'search.keyClose': 'Close',
  // The line under every page (ArkpediaFooter).
  'footer.note': 'Unofficial fan reference. Game content belongs to its respective owners.',
  'footer.about': 'About',
  'footer.credits': 'Credits',
  'footer.privacy': 'Privacy',
  'footer.cookies': 'Cookies',
  'footer.endfield': 'Endfield on Arkpedia',
});
