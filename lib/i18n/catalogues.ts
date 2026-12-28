import { WRIST_TEXT } from '@/components/landship/WristStrings';
import { LANDSHIP_TEXT } from '@/components/landship/strings';
import { HOME_SCREEN_TEXT } from '@/components/home/homeScreenStrings';
import { CCB_TEXT } from '@/components/ccb/strings';
import { HOME_TEXT } from '@/components/home/strings';
import { CHROME_TEXT } from '@/components/layout/strings';
import { COMMON_TEXT } from '@/components/ui/strings';
import { NAV_TEXT } from '@/lib/nav/strings';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import { EVENT_TEXT } from '@/components/events/strings';
import { SCHEDULE_TEXT } from '@/components/schedule/strings';
import { STRONGHOLD_TEXT } from '@/components/gamemodes/strings';
import { PULLS_TEXT } from '@/components/pulls/strings';
import { GACHA_TEXT } from '@/components/gacha/strings';
import { COMMUNITY_TEXT, POLLS_TEXT } from '@/components/community/strings';
import { TIER_LIST_TEXT } from '@/lib/tier-list/strings';
import { CHART_TEXT } from '@/lib/tier-list/chartStrings';
import { BASE_TEXT } from '@/components/base/strings';
import { BASE_LAB_TEXT } from '@/components/base/labStrings';
import { BASE_CALC_TEXT } from '@/lib/base/strings';
import { PLANNER_TEXT } from '@/components/planner/strings';
import { FARMING_TEXT } from '@/components/farming/strings';
import { RECRUITMENT_TEXT } from '@/components/recruitment/strings';
import { SELECTORS_TEXT } from '@/components/selectors/strings';
import { MATRIX_TEXT } from '@/components/matrix/strings';
import { TRENDS_TEXT } from '@/components/trends/strings';
import { DPS_TEXT } from '@/components/dps/strings';
import { DPS_MODEL_TEXT } from '@/lib/dps/strings';
import { ACCOUNT_TEXT } from '@/components/account/strings';
import { ACCOUNT_IMPORT_TEXT } from '@/components/account-import/strings';
import { FRIENDS_TEXT } from '@/components/friends/strings';
import { PRIVACY_TEXT, SUPPORT_TEXT } from '@/components/privacy/strings';
import { GAMES_TEXT } from '@/components/minigames/strings';
import { MUSIC_GUESSER_TEXT } from '@/components/music-guesser/strings';
import { MUSIC_TEXT } from '@/components/music/strings';
import { REPORT_TEXT } from '@/components/translations/strings';
import { SITE_UPDATES_TEXT } from '@/components/site-updates/strings';
import { CHANGELOG_TEXT } from '@/lib/changelog/strings';
import { SKINS_TEXT } from '@/components/skins/strings';
import { STAGES_TEXT } from '@/components/stages/strings';
import { ENEMIES_TEXT } from '@/components/enemies/strings';
import { TECHNIQUES_TEXT } from '@/components/techniques/strings';
import { STORY_TEXT } from '@/components/story/strings';
import { WORLD_TEXT } from '@/components/world/strings';
import { GAME_MODES_TEXT } from '@/components/game-modes/strings';
import { INFO_TEXT } from '@/components/info/strings';
import { sourceHash, textKey, type TextCatalogue } from './siteText';
import type { ShippedSiteText } from './shippedSiteText';

/**
 * Every catalogue on the text layer, in the order Admin lists them. A feature that moves
 * its text onto the layer adds its catalogue here: this list is what a language is
 * translated from, and what the translated share is counted against.
 */
export const SITE_TEXT: readonly TextCatalogue[] = [
  CHROME_TEXT, NAV_TEXT, COMMON_TEXT, HOME_TEXT, LANDSHIP_TEXT, WRIST_TEXT, HOME_SCREEN_TEXT, OPERATOR_TEXT, CCB_TEXT, STRONGHOLD_TEXT, SCHEDULE_TEXT,
  EVENT_TEXT, PULLS_TEXT, GACHA_TEXT, COMMUNITY_TEXT, POLLS_TEXT, TIER_LIST_TEXT, CHART_TEXT, BASE_TEXT,
  BASE_CALC_TEXT, BASE_LAB_TEXT, PLANNER_TEXT, FARMING_TEXT, RECRUITMENT_TEXT, SELECTORS_TEXT, MATRIX_TEXT, DPS_TEXT,
  DPS_MODEL_TEXT, TRENDS_TEXT, ACCOUNT_TEXT, ACCOUNT_IMPORT_TEXT, FRIENDS_TEXT, PRIVACY_TEXT, SUPPORT_TEXT, MUSIC_TEXT,
  GAMES_TEXT, MUSIC_GUESSER_TEXT, REPORT_TEXT, SITE_UPDATES_TEXT, CHANGELOG_TEXT, SKINS_TEXT, STAGES_TEXT, ENEMIES_TEXT, TECHNIQUES_TEXT, STORY_TEXT,
  WORLD_TEXT, GAME_MODES_TEXT, INFO_TEXT];

/** `renamed`: the owner renamed this menu name or destination in Menu layout, so `english` is
 *  theirs, not the catalogue's (lib/i18n/languageModel.ts, effectiveMessages). */
export interface SiteMessage { key: string; feature: string; english: string; hash: string; renamed?: true }

/** The catalogues as one flat list of messages by address. */
export function siteMessages(catalogues: readonly TextCatalogue[] = SITE_TEXT): SiteMessage[] {
  return catalogues.flatMap(catalogue => Object.entries(catalogue.messages).map(([key, english]) => (
    { key: textKey(catalogue.feature, key), feature: catalogue.feature, english, hash: sourceHash(english) })));
}

/** What the build ships for the API routes (lib/i18n/shippedSiteText.ts): the messages and
 *  Admin's feature list, so no API route imports this file. */
export function shippedSiteText(): ShippedSiteText {
  return { features: SITE_TEXT.map(({ feature, title }) => ({ feature, title })), messages: siteMessages() };
}
