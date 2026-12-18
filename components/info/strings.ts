import { defineText } from '@/lib/i18n/siteText';

/**
 * The site's own pages about itself and its edges: /about, /credits, /search and the
 * 404 and 500 pages. A credited project's name, a link's address, a licence's own text and a
 * font's copyright line are record text; the people's handles and addresses on /about are
 * placeholders the page fills.
 */
export const INFO_TEXT = defineText('info', 'About, credits, search and errors', {
  // /about.
  'endfield.about.title': 'About Arkpedia Endfield',
  'endfield.about.description': 'Who makes Arkpedia Endfield, how to contact the team and where our data comes from.',
  'endfield.about.eyebrow': 'Endfield Industries // About',
  'endfield.about.sub': 'An independent community reference for Arknights: Endfield.',
  'endfield.about.fan': 'Arkpedia Endfield is an unofficial fan project. The names, characters, artwork, music and game data from Arknights: Endfield belong to their respective owners.',
  'endfield.credits.eyebrow': 'Endfield Industries // Credits',
  'endfield.credits.intro': 'Thank you to the community projects that make this reference possible. The game data and artwork from Arknights: Endfield belong to their respective owners.',
  'about.title': 'About Arkpedia',
  'about.description': 'What Arkpedia is, who makes it and where its data comes from.',
  'about.eyebrow': 'Rhodes Island // About',
  'about.heading': 'About Arkpedia',
  'about.sub': 'An independent Arknights community reference and planning site.',
  'about.nav.people': 'People',
  'about.nav.credits': 'Project & credits',
  'about.nav.contact': 'Contact',
  'about.people': 'The people behind Arkpedia',
  // {owner} and {maintainer} are the people's handles, {email} an address.
  'about.team': '{owner} founded and owns Arkpedia. Its current main developer and maintainer is {maintainer}.',
  'about.source': 'Source code and community contributions: {link}.',
  'about.sourceLink': 'arkpedia/arkpedia ↗',
  'about.credits': 'Fan project and credits',
  'about.fan': 'Arkpedia is an unofficial fan project and is not affiliated with or endorsed by Hypergryph, Yostar or their affiliates. Arknights names, characters, artwork, music and game data belong to their respective rights holders.',
  'about.licences': 'Code, assets and third-party libraries have separate licences. See {link} for attribution and source links. Community projects linked from Arkpedia are independent services.',
  'about.licencesLink': 'Credits and licences',
  'about.resource': 'The site is provided as a community resource. Game information and estimates can change; check the game before making purchases or other decisions.',
  'about.contact': 'Contact and privacy',
  'about.support': 'For website support, privacy requests or rights-holder concerns, contact {maintainer} at {email}. Please do not send passwords, login codes or game tokens.',
  'about.sponsors': 'For sponsorships and inquiries unrelated to the Arkpedia website, contact {owner} at {email}.',
  'about.privacy': 'Privacy notice',
  'about.cookies': 'Cookies & privacy choices',

  // /credits.
  'credits.title': 'Credits',
  'credits.description': 'Who makes Arkpedia, and the sources, fonts and projects it builds on.',
  'credits.eyebrow': 'Rhodes Island // Credits',
  'credits.heading': 'Credits',
  'credits.sub': 'The projects and sites Arkpedia is built on, and the licences it uses.',
  'credits.intro': 'Arknights and its art, the animated outfit art included, belong to Hypergryph and Yostar. Arkpedia is a fan site and shows them for reference. Its data comes from the game and from the community projects below. Thank you to everyone who keeps them going.',
  // lib/credits/sources.ts CREDIT_GROUPS keeps the English by id.
  'credits.group.game': 'Game data and art',
  'credits.group.voice': 'Voice lines',
  'credits.group.tools': 'Tools and maps',
  'credits.own': "Arkpedia's own data",
  'credits.licences': 'Licences',
  'credits.spine': 'The animated outfit art plays with the Spine Runtimes (spine-ts 3.8), copyright Esoteric Software LLC. Arkpedia holds a Spine Essential licence, and uses the runtimes under the Spine Runtimes License.',
  'credits.licence': 'Licence',
  'credits.source': 'Source',
  'credits.spineLicence': 'Spine Runtimes License',
  'credits.fonts': "The site's typefaces are {fonts}, served by Arkpedia itself under the SIL Open Font License 1.1.",
  'credits.listJoin': ', ',
  'credits.listLast': '{rest} and {last}',
  'credits.ofl': 'SIL Open Font License 1.1',

  // /search.
  'search.titleNamed': '{query} — Search',
  'search.title': 'Search',
  'search.description': 'Search Arkpedia: operators, artists and voice actors, events, stages, enemies, music and every page.',
  'search.eyebrow': 'Rhodes Island // Search',
  'search.heading': 'Search',
  'search.sub': "Operators, artists and voice actors, events, stages, enemies, music, every page of the site, and the community's YouTube and Twitch.",
  'search.field': 'Search Arkpedia',
  'search.placeholder': 'Search Arkpedia…',
  'search.examples': 'Search covers every operator, stage, event, track and page. Try one:',
  'search.unavailable': 'Search is unavailable right now.',
  'search.loading': 'Loading search…',
  'search.none': 'Nothing found for “{query}”.',
  'search.capped': 'The first {shown} of {count} results for “{query}”.',
  'search.count': '{count} {count, plural, one {result} other {results}} for “{query}”.',
  // The places under the examples, before a query.
  'search.browse': 'Or browse',

  // The error pages.
  'error.404.title': 'Page not found',
  'error.404.description': 'The page you asked for is not on Arkpedia.',
  'error.404.eyebrow': 'Rhodes Island // Error 404',
  'error.404.heading': 'Page not found',
  'error.404.sub': 'Nothing lives at this address. It may have moved, or the link may be mistyped.',
  'error.500.title': 'Something went wrong',
  'error.500.description': 'Arkpedia hit an error loading this page.',
  'error.500.eyebrow': 'Rhodes Island // Error 500',
  'error.500.heading': 'Something went wrong',
  'error.500.sub': 'This page failed to load. Try again in a moment; if it keeps happening, the page is broken on our side.',
  'error.instead': 'Where to go instead',
  'error.quickNav': 'Quick navigation',
  'error.404.lead': 'Check the address for a typo, or carry on from one of the pages below.',
  'error.500.lead': 'Reload to try again, or carry on from one of the pages below. If it keeps happening, tell us through the form on the Support page.',
  'error.home': 'Home',
  'error.tryAgain': 'Try again',
  'error.searchFor': 'Search for “{query}”',

  // Places to carry on from (components/info/usePlaces.ts): what each page holds, under its
  // name in the menus.
  'place./operators': 'Stats, skills, modules and voice lines.',
  'place./stages': 'Maps, enemies, drops and side stories.',
  'place./enemies': 'Handbook entries, resistances and combat traits.',
  'place./schedule': 'Live events, banners, rewards and the CN forecast.',
  'place./skins': 'Collections, rerun windows and store prices.',
  'place./music': 'Monster Siren albums, tracks and event themes.',
  'place./search': 'Every operator, event, stage, enemy, song and page.',
  'place./support': 'The feedback form, and how to reach the people behind Arkpedia.',
});
