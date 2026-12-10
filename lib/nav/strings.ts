import { defineText } from '@/lib/i18n/siteText';
import { GROUPS, LOOSE, PROFILE_LINKS } from './navLinks';

/*
 * The menus' text. Its English is data: a menu's name and a destination's label come from the
 * page catalogue, and the owner may rename either in Admin's Menu layout. So a label is keyed
 * by what it names, the menu's id or the destination's address, never by its wording, and a
 * component hands the label it is about to show to `useSiteLabel('nav')` as the English.
 */
export const navGroupKey = (id: string) => `group.${id}`;
export const navItemKey = (href: string) => `item.${href}`;

export const NAV_TEXT = defineText('nav', 'Menu names and destinations', Object.fromEntries([
  ...GROUPS.map(group => [navGroupKey(group.id), group.label]),
  ...[...GROUPS.flatMap(group => group.items), ...LOOSE, ...PROFILE_LINKS].map(link => [navItemKey(link.href), link.label]),
]));
