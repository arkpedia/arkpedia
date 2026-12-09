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
import { SITE_UPDATES_TEXT } from '@/components/site-updates/strings';
import { SKINS_TEXT } from '@/components/skins/strings';
import { STAGES_TEXT } from '@/components/stages/strings';
import { ENEMIES_TEXT } from '@/components/enemies/strings';
import { TECHNIQUES_TEXT } from '@/components/techniques/strings';
import { STORY_TEXT } from '@/components/story/strings';
import { WORLD_TEXT } from '@/components/world/strings';
import { GAME_MODES_TEXT } from '@/components/game-modes/strings';
import { INFO_TEXT } from '@/components/info/strings';
import { sourceHash, textKey, type TextCatalogue } from './siteText';

/**
 * Every catalogue on the text layer, in the order Admin lists them. A feature that moves
 * its text onto the layer adds its catalogue here: this list is what a language is
 * translated from, and what the translated share is counted against.
 */
export const SITE_TEXT: readonly TextCatalogue[] = [CHROME_TEXT, NAV_TEXT, COMMON_TEXT, HOME_TEXT, OPERATOR_TEXT, CCB_TEXT, STRONGHOLD_TEXT, SCHEDULE_TEXT, EVENT_TEXT, PULLS_TEXT, GACHA_TEXT, COMMUNITY_TEXT, POLLS_TEXT, TIER_LIST_TEXT, CHART_TEXT,
  SITE_UPDATES_TEXT, SKINS_TEXT, STAGES_TEXT, ENEMIES_TEXT, TECHNIQUES_TEXT, STORY_TEXT, WORLD_TEXT, GAME_MODES_TEXT, INFO_TEXT];

export interface SiteMessage { key: string; feature: string; english: string; hash: string }

/** The catalogues as one flat list of messages by address. */
export function siteMessages(catalogues: readonly TextCatalogue[] = SITE_TEXT): SiteMessage[] {
  return catalogues.flatMap(catalogue => Object.entries(catalogue.messages).map(([key, english]) => (
    { key: textKey(catalogue.feature, key), feature: catalogue.feature, english, hash: sourceHash(english) })));
}
