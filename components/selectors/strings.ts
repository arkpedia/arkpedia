import { defineText } from '@/lib/i18n/siteText';

/**
 * The Selector Tickets page's own text: the page, its score rules, the Personalize
 * recommendations panel and the lines of an operator's score breakdown. Ticket, pack, event and
 * operator names are the game's records and are printed as they are; the ticket descriptions
 * and notes come with the compiled catalogue (lib/selectors/catalogue.ts).
 */
export const SELECTORS_TEXT = defineText('selectors', 'Selector Tickets', {
  'page.title': 'Selector Tickets',
  'page.description': 'Which operators each Arknights selector ticket can pick, and how to choose.',
  'page.eyebrow': 'Rhodes Island // Guides',
  'page.sub': 'Compare the current 6★ selectors for your roster.',
  // {doctor} is a slot: the account's name in bold.
  'account.using': 'Using {doctor} · {server}',
  'account.unnamed': 'your imported account',
  'account.import': 'Import your account for personalized recommendations.',
  'account.manage': 'Manage account',
  'missingRatings': 'Some operators have no available enabled rating. Those operators show available subtotals.',
  // The note above a ticket's operators: one of the first three, then the fourth when ratings are missing.
  'note.customized': 'Scores use your personalization settings.',
  'note.account': 'Scores include your imported roster bonuses.',
  'note.base': 'Base scores only. Import your account to apply roster bonuses.',
  'note.missing': 'Operators without an available enabled rating show an available subtotal; the breakdown identifies missing data.',
  'note.joined': '{note} {missing}',
  // A ticket card. {label} is the card's name.
  'card.cn': '{label} · CN',
  'card.eventPack': '{event} · {pack}',
  'card.eventFree': '{event} · Free reward',
  'card.loginGift': 'To Look Back on Terra · 3-day login gift',
  'card.view': 'View operators',
  // How the score works.
  'rules.title': 'How the score works',
  'rules.ratings': 'Kukkikaze and community ratings each contribute −1.25 at 5.8, increasing by +0.25 per 0.1 rating up to a maximum of +2: 6.3 gives 0, 6.7 gives +1, and both 7.1 and 7.2 give +2. Community averages round to one decimal, as on Power Scale. If only one rating is available, its points double.',
  'rules.components': 'Every scoring component can be turned on or off with Yes / No. Each enabled main priority skill adds +0.5. Sub priority skills add 0 by default, or +0.1 each when enabled in Personalize recommendations. A skill with several mastery recommendations counts once, using its highest priority. Choose “I like IS” or “I like RA” in Personalize recommendations to add +1 for each matching mode’s module (+2 when both match). Both start off.',
  // {superMeta} is "Super-meta includes Kukkikaze 7.0+ operators", with or without the named list.
  'rules.coverage': 'Coverage bonuses add +0.5 for Arts dealers, +0.5 for True damage dealers, +1 for a super-meta operator, and +0.25 for talent-based invisibility reveal. Account defaults use three or fewer owned 6★ Casters / Supporters for Arts, and no owned 6★ dealer for True damage. Owning a super-meta operator or a talent-based reveal operator turns off its coverage bonus. {superMeta}. Without an account, talent reveal adds +0.25 and the other coverage bonuses start off. Personalize recommendations lets you choose Yes / No manually. Damage types include skills, talents and summons; reveal excludes skills and module upgrades.',
  'rules.superMeta': 'Super-meta includes Kukkikaze 7.0+ operators',
  'rules.superMetaNamed': 'Super-meta includes Kukkikaze 7.0+ operators plus {names}',
  'rules.pools': 'Three-operator ticket scores add all three operator totals, including owned operators. Operators and ticket pools are sorted by score, highest first; equal scores are alphabetical. Red: below 0. Yellow: 0 to under 5. Green: 5 or higher. Owned operators keep their score and show an Owned label. Hover or focus a portrait for its score breakdown; click it for the operator preview.',
  // Personalize recommendations.
  'yes': 'Yes',
  'no': 'No',
  'kukkikazeRating': 'Kukkikaze rating',
  'communityAverage': 'Community average',
  'seeScoring': 'See scoring',
  'scale.key': 'Rating → points',
  'scale.maximum': 'Maximum +2',
  'scale.label': 'Rating to recommendation points',
  'scale.note': 'Community averages round to one decimal. If only one rating is available, its points double. Turning a rating off removes its points without doubling the other rating.',
  'mainSkills': 'Main priority skills',
  'subSkills': 'Sub priority skills',
  'perSkill': '· {points} / skill',
  'coverage.arts': 'Lack Arts damage dealers',
  'coverage.trueDamage': 'Lack True damage dealers',
  'coverage.gameDestroyer': 'Lack super-meta operators',
  'coverage.reveal': 'Lack invisibility reveal',
  'coverage.artsNote': 'Account default: three or fewer owned 6★ Casters / Supporters combined.',
  'coverage.trueDamageNote': 'Account default: no owned 6★ True damage dealer.',
  'coverage.gameDestroyerNote': 'Includes Kukkikaze ratings of 7.0+.',
  'coverage.gameDestroyerNoteNamed': 'Includes Kukkikaze ratings of 7.0+ plus {names}.',
  'coverage.revealNote': 'Base talents only; skills and module upgrades are excluded.',
  'coverage.artsShort': 'Account: ≤3 owned 6★ Casters / Supporters.',
  'coverage.revealShort': 'Talents only.',
  // Where a coverage answer comes from, after its points.
  'points': '· {points}',
  'pointsFrom': '· {points} · {source}',
  'from.manual': 'Manual',
  'from.unknown': 'Account: unknown',
  'from.account': 'Account',
  'likesIS': 'I like IS',
  'likesRA': 'I like RA',
  'likesModule': '· {mode} module +1',
  'reset': 'Reset defaults',
  'useAccount': 'Use account defaults',
  // An operator's score breakdown, one line per scoring component.
  'line.kukkikaze': 'Kukkikaze rating',
  'line.kukkikazeOnly': 'Kukkikaze rating ×2 (no community rating)',
  'line.community': 'Community rating',
  'line.communityOnly': 'Community rating ×2 (no Kukkikaze rating)',
  'line.mainSkills': '{count, plural, one {# main priority skill} other {# main priority skills}}',
  'line.subSkills': '{count, plural, one {# sub priority skill} other {# sub priority skills}}',
  'line.isModule': 'Integrated Strategies module',
  'line.raModule': 'Reclamation Algorithm module',
  'line.reveal': 'Invisibility reveal talent',
  'line.arts': 'Arts coverage: lacking Arts dealers',
  'line.trueDamage': 'True damage coverage: lacking True damage dealers',
  'line.superMeta': 'Super-meta coverage: lacking a super-meta operator',
});
