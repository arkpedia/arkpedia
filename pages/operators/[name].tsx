import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { videoWatchUrl } from '@/lib/dashboard/videoPlacements';
import { hasMusicClaimRisk } from '@/lib/music/claimRisk';
import { formatChapterTime } from '@/lib/ui/formatSeconds';
import { markLanded } from '@/lib/ui/landed';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { completeOperatorText } from '@/lib/operators/operatorTextServer';
import TranslationNote from '@/components/operators/TranslationNote';
import CombatText, { CombatKeywords } from '@/components/operators/CombatText';
import type { EditorialGuideEntry } from '@/lib/dashboard/operatorGuide';
import { withOperatorGuides } from '@/lib/dashboard/operatorGuideStore';
import { hasMasteryPriority, masteryOrderLabel, masteryPriorityGroups } from '@/lib/operators/skillRecommendation';
import { MasteryPriorityGrid, RecommendationBadge } from '@/components/operators/MasteryPriorities';
import { useGuideText } from '@/lib/i18n/useGuideText';
import PageMeta from '@/components/layout/PageMeta';
import { operatorJsonLd } from '@/lib/seo/structuredData';
import BaseSkillText from '@/components/operators/BaseSkillText';
import { getModuleStageEffects } from '@/lib/operators/moduleEffects';
import { useContentUrl } from '@/lib/content/context';
import { cssUrl } from '@/lib/content/urls';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { shippedOperatorDirectory, type OperatorDirectory } from '@/lib/operators/operatorDirectory';
import { withSiteTables, withContentPage } from '@/lib/content/server';
import { readDataTable } from '@/lib/content/dataTable';
import { completeOperatorExtras } from '@/lib/operators/operatorExtras';
import { GetStaticPaths, GetStaticProps } from 'next';
import Image from '@/components/content/ContentImage';
import ResponsiveSkinArtwork from '@/components/skins/ResponsiveSkinArtwork';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { previousPage } from '@/lib/nav/pageTrail';
import { restoreScrollOnReturn } from '@/lib/nav/scrollRestoration';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useReaderValue } from '@/lib/time/readerClock';
import { getAllOperators, getOperatorByName, getTemporaryOperators } from '@/lib/operators/operators';
import { temporaryDetail, temporaryIdentity, temporaryPageName, type TemporaryOperator, type TemporaryIdentity } from '@/lib/operators/temporaryOperators';
import { operatorPageNames } from '@/lib/operators/operatorPagePaths';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { portraitStatus } from '@/lib/operators/operatorPortrait';
import OperatorSearch from '@/components/operators/OperatorSearch';
import FactionNames from '@/components/operators/FactionNames';
import CommunityStats from '@/components/community/CommunityStats';
import { operatorHref, isOperatorSection, OperatorSection } from '@/lib/operators/operatorHref';
import { operatorTagLabels } from '@/lib/operators/operatorTags';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { REPORT_TEXT } from '@/components/translations/strings';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import { useAppearanceName } from '@/components/operators/useAppearanceName';
import { useOperatorDraft } from '@/lib/i18n/useOperatorDraft';
import { KNOWN_LANGUAGES } from '@/lib/i18n/languages';
import { CHROME_TEXT } from '@/components/layout/strings';
import { moduleEffectKind, recordTextLookups, useOperatorRecordText } from '@/lib/i18n/useOperatorRecordText';
import { useOperatorStory } from '@/lib/i18n/useOperatorStory';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import type { SearchableOperatorRecord as SearchableOperator } from '@/lib/operators/operatorSearch';
import type { Operator } from '@/lib/operators/operatorTextTypes';
import type { SkillRangeChange } from '@/lib/operators/skillRangeChange';
import { GuideEntry, SkillTechnique, getSkillList, getSkillCost, CostGroup, getWelfareInfo } from '@/lib/operators/operatorTypes';
import { SynergyPortrait, SynergySources } from '@/components/techniques/SynergySources';
import { useQuotedEffects } from '@/lib/i18n/useQuotedEffects';
import { synergyNote, techniqueNote } from '@/lib/techniques/techniqueNotes';
import { useTechniqueText } from '@/components/techniques/useTechniqueText';
import { MEMBER_TO_UMBRELLA, UMBRELLA_DESCRIPTIONS, skillTechniques, talentTechniques } from '@/lib/techniques/autoTechniques';
import { buildTechniqueGroups } from '@/lib/techniques/buildTechniqueGroups';
import { SYNERGY_CLASS_NAMES, findSynergyMatches, isSynergyExcluded, namesContainingSynergyTerms } from '@/lib/techniques/synergyDetection';
import { getClassIconPath, getBranchIconPath, getFactionIconPath } from '@/lib/operators/classBranchIcons';
import { withReleasedDebut } from '@/lib/operators/releasedRoster';
import { operatorReleaseLabel } from '@/lib/operators/operatorAvailability';
import { publicFileExists } from '@/lib/assets/publicAssets';
import { fetchVideoOEmbedInfo } from '@/lib/music/youtube';
import {
  canonicalOperatorAppearances,
  getOperatorAppearances,
  temporaryOperatorAppearances,
  Appearance,
} from '@/lib/operators/operatorAppearances';
import SKILL_RANGES from '@/data/skill-ranges.json';
import OPERATOR_DEPLOY from '@/public/operator-deploy.json';
import { getSkillTiming, SkillTiming } from '@/lib/operators/skillTiming';
import { getSkillIconPath, getBaseSkillIconPath, baseSkillDisplayName, talentDisplayName, getEssentialIconPath, getMaterialIconPath } from '@/lib/operators/operatorIconPaths';
import { getAllSkins } from '@/lib/skins/skins';
import { parsePrices, formatPrices } from '@/lib/skins/skinPrice';
import SkinZoomOverlay from '@/components/skins/SkinZoomOverlay';
import { appearanceSkinId, operatorDynamicArt } from '@/lib/skins/dynamicArt';
import { withOperatorDynamicArt, loadDynamicArtIndex } from '@/lib/skins/dynamicArtFallback';
import { highlightStats } from '@/components/ui/HighlightedText';
import { applyModuleAttackRange, getOperatorAttackRanges, OperatorAttackRange as AttackRangeChoice } from '@/lib/operators/operatorAttackRanges';
import OperatorAttackRange from '@/components/operators/OperatorAttackRange';
import RangeComparison, { MeleeRedeploymentArea } from '@/components/operators/OperatorRangeComparison';
import { operatorBelongsToFaction } from '@/lib/operators/factionAliases';
import OPERATOR_FORMS from '@/data/operator-forms.json';
import OperatorChibi from '@/components/operators/OperatorChibi';
import type { ChibiFacings } from '@/lib/operators/chibi';
import OperatorSummons from '@/components/operators/OperatorSummons';
import type { Summon } from '@/lib/operators/summonStats';
import OperatorStatsPanel from '@/components/operators/OperatorStatsPanel';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import OperatorTalents from '@/components/operators/OperatorTalents';
import OperatorTraitLines from '@/components/operators/OperatorTraitLines';
import { traitPhases } from '@/lib/operators/operatorTrait';
import LodestarTalentDemo from '@/components/operators/LodestarTalentDemo';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import OperatorCredits from '@/components/operators/OperatorCredits';
import OperatorAppearancePicker from '@/components/operators/OperatorAppearancePicker';
import OperatorArtworkCaption from '@/components/operators/OperatorArtworkCaption';
import { turnDirection } from '@/components/operators/useCaptionHandoff';
import { getOperatorArtworkCredits, ArtworkCredit } from '@/lib/operators/operatorArtworkCredits';
import OperatorStatModifiers from '@/components/operators/OperatorStatModifiers';
import OperatorFilesPanel from '@/components/operators/OperatorFilesPanel';
import { useClassWord } from '@/components/operators/classStrings';
import { useRecordLineWords, type RecordLineNames } from '@/components/operators/recordLineWords';
import { useFacilityWord } from '@/components/base/facilityStrings';
import OperatorVoiceLines from '@/components/operators/OperatorVoiceLines';
import StyledSelect from '@/components/ui/StyledSelect';
import pageStyles from '@/components/operators/OperatorPage.module.css';
import { materialOrderFor, sortMaterials } from '@/lib/farming/materialSortOrder';
import { plannerCostNames } from '@/lib/farming/materialCatalogue.mjs';
import { loadMaterialCatalogue } from '@/lib/farming/materialCatalogueServer';
import { withMaterialOrder } from '@/lib/content/materialOrderFallback';
import { getOperatorVoiceData, OperatorVoiceData } from '@/lib/operators/operatorVoices';
import OperatorRelationPopover, { RelatedOperator } from '@/components/operators/OperatorRelationPopover';
import { useAssetUrl } from '@/lib/assets/assetRetry';

interface SynergyMatchOperator {
  name: string;
  rarity: number | null;
}

interface AutoSynergyBadge {
  label: string;
  skillIconPath: string | null;
  talentLabel: string | null;
  sourceText: string | null;
  matchedKeyword: string | null; // the faction/class name (or its demonym) as it literally appears in sourceText, for highlighting
}

interface AutoSynergyEntry {
  operatorName: string;
  operatorIconPath: string;
  isContributor: boolean;
  badges: AutoSynergyBadge[];
}

interface AutoSynergyGroup {
  name: string;
  type: 'faction' | 'class';
  entries: AutoSynergyEntry[]; // contributors first (rarity desc), then members (rarity desc), capped at 10 total, no pagination
}

/**
 * One of an operator's class forms. Amiya is the only operator the game gives these to:
 * three templates behind one name, switched in the field rather than raised separately.
 */
interface OperatorForm {
  name: string;
  label: string;
  internalName: string;
}

interface Props {
  sharedBannerWindows?: boolean;
  temporary?: TemporaryIdentity;
  relatedForms?: { page: string; label: string }[];
  chibis?: Record<string, ChibiFacings>;
  summons?: Summon[];
  epTrack?: { id: string; title: string; copyright: boolean } | null;
  overviewRanges: AttackRangeChoice[];
  artworkCredits: Record<string, ArtworkCredit>;
  factionEmblem: string | null;
  skillTimings: (SkillTiming | null)[][];
  operator: Operator;
  appearances: Appearance[];
  skinObtainByLabel: Record<string, string>; // appearance label (skin name) -> formatted price text, e.g. "18 OP" or "400 DC" -- only present for skins with a parseable certificate/OP price
  synergyMatches: SynergyMatchOperator[][]; // one entry per operator.synergies[i], parallel arrays
  autoSynergyGroups: AutoSynergyGroup[]; // auto-detected from skill/talent text mentioning this operator's own faction/class -- separate from the manually-authored operator.synergies above
  techniqueUnitIcons: Record<string, SearchableOperator>; // unit name -> resolved operator data, for techniques that reference another operator instead of a plain name
  techniqueBranchOperators: Record<string, SearchableOperator[]>; // branch name -> up to 5 operators of that branch, for techniques that reference a branch
  techniqueGroupOperators: Record<string, SearchableOperator[]>; // custom group name -> its member operators (supplied directly in the JSON, no icon)
  techniqueRelatedOperators: Record<string, { entries: SearchableOperator[]; totalCount: number }>; // technique name -> up to 4 OTHER operators (rarity desc) who share it, plus the full count, for the "show related operators" click-to-expand feature on plain techniques
  forms: OperatorForm[] | null; // every form of this operator, the viewed one included, from the game's own char_patch_table -- null for the 425 operators that have only one
  /** This operator's skills that change its attack range, by skill slot ("1", "2", "3").
   *  Absent for the operators whose skills all leave the range alone, which is most of
   *  them: 174 of 400-odd have any. Built by scripts/build-skill-ranges.mjs. */
  skillRanges: Record<string, SkillRangeChange> | null;
  voiceData: OperatorVoiceData | null;
  branchRelatedOperators: RelatedOperator[];
  relatedByArtist: Record<string, RelatedOperator[]>;
  relatedByVoiceActor: Record<string, RelatedOperator[]>;
  /** The release's material catalogue order (data/material-catalogue.json), for the materials
   *  this operator costs: what every cost row sorts by. */
  materialOrder: string[];
  /** Each animated artwork's model.json, by appearance label (data/dynamic-art.json,
   *  lib/skins/dynamicArt.ts): only the artworks that have one. Absent from a release compiled
   *  before animated art, where every artwork then opens as a still picture, as it did. */
  dynamicArt?: Record<string, string>;
}

/** "M1", or "Level 7 and M2" -- the levels a skill's range changes at. Every skill that
 *  changes today changes exactly once, so the plural branch is for a gamedata that
 *  stops being that tidy rather than for anything on the site now. */
function formatLevelList(labels: string[], join: (levels: string, last: string) => string): string {
  if (labels.length <= 1) return labels[0] ?? '';
  return join(labels.slice(0, -1).join(', '), labels[labels.length - 1]);
}

/** The artwork's `sizes`: the shown outfit, the one going out and the one fetched ahead
 *  all say the same, so the browser picks the same rendition for each and a fetched-ahead
 *  picture is the one shown. */
const ARTWORK_SIZES = '(max-width: 900px) 100vw, 40vw';
/** How long the artwork on screen waits for the next outfit's picture before it turns
 *  anyway (ms): lib/ui/imageArrival.ts's HOLD_MS, after which a picture that has not come
 *  is shown as it is. */
const WARM_WAIT_MS = 1500;

/** The record's own obtain keys (howToObtain), worded by the operators catalogue. A key the
 *  catalogue does not know is shown as the record has it. */
const OBTAIN_KEYS: Record<string, keyof typeof OPERATOR_TEXT.messages> = {
  'Limited': 'obtain.limited',
  'Standard Headhunting': 'obtain.standard',
  'Kernel Headhunting': 'obtain.kernel',
  'Recruitment': 'obtain.recruitment',
  'Shop Operator': 'obtain.shop',
};

/* A form's label is its class, except that our class icons are filed under the class
   names our records use. Amiya's three labels happen to BE those names, so this is a
   pass-through today and the lookup exists so a future form labelled something other
   than its class does not silently lose its icon. */
const FORM_CLASS: Record<string, string> = {
  Caster: 'Caster', Guard: 'Guard', Medic: 'Medic',
};

/* The sections proper: every place the page can open at (lib/operators/operatorHref.ts)
   except its top, which the overview and the artwork are. */
type SectionKey = Exclude<OperatorSection, 'overview' | 'artwork'>;

function sumCostGroups(groups: (CostGroup | null | undefined)[]): CostGroup {
  const totals = new Map<string, number>();
  for (const group of groups) {
    if (!group) continue;
    for (const item of group) {
      const qty = typeof item.quantity === 'number' ? item.quantity : parseFloat(String(item.quantity)) || 0;
      totals.set(item.name, (totals.get(item.name) || 0) + qty);
    }
  }
  return Array.from(totals.entries()).map(([name, quantity]) => ({ name, quantity }));
}

function CostRow({ cost, order, promotion = false }: { cost: CostGroup | null | undefined; order: readonly string[]; promotion?: boolean }) {
  const text = useSiteText(OPERATOR_TEXT);
  const { itemName } = useOfficialRecordNames();
  if (!cost || cost.length === 0) return <p className="hint">{text('costs.none')}</p>;
  const sorted = sortMaterials(cost, order);
  const renderItem = (item: CostGroup[number], index: number) => {
    const iconPath = getMaterialIconPath(item.name);
    return (
      <span key={`${item.name}-${index}`} className="op-cost-item" title={itemName(item.name)}>
        {iconPath && <Image src={iconPath} alt={itemName(item.name)} width={36} height={36} />}
        <b>×{item.quantity}</b>
      </span>
    );
  };
  return (
    <div className={`op-cost-row${promotion ? ` ${pageStyles.promotionCosts}` : ''}`}>
      {promotion ? (
        <>
          {sorted.filter(item => item.name === 'LMD').map(renderItem)}
          <span className={pageStyles.promotionMaterials}>
            {sorted.filter(item => item.name !== 'LMD').map(renderItem)}
          </span>
        </>
      ) : sorted.map(renderItem)}
    </div>
  );
}

/** Every umbrella description (Enhance Arts Damage, Elemental Damage,
 * etc.) that this technique name belongs to -- e.g. an operator with
 * "Burn" also shows Elemental Damage's own definition alongside it,
 * since Burn is a member of that umbrella. Empty if the technique
 * isn't in any umbrella, or its umbrella(s) have no definition of
 * their own (most umbrellas don't -- only ones with real
 * stacking/interaction rules that aren't obvious from the member list
 * alone, like Enhance Arts Damage and Elemental Damage). */
function getUmbrellaDefinitions(techName: string | null, words: ReturnType<typeof useTechniqueText>): string[] {
  if (!techName) return [];
  const umbrellas = MEMBER_TO_UMBRELLA[techName] || [];
  return umbrellas.map((u) => UMBRELLA_DESCRIPTIONS[u] && words.umbrella(u, UMBRELLA_DESCRIPTIONS[u]).text).filter((d): d is string => !!d);
}

function TechniqueList({
  translate,
  summary,
  section,
  techniques,
  techniqueUnitIcons,
  techniqueBranchOperators,
  techniqueGroupOperators,
  techniqueRelatedOperators,
}: {
  translate: (english: string) => string;
  summary?: string;
  /** The section the list is drawn in (Skills, or Talents for a talent's details): an
   *  operator it links to opens there (operatorHref). */
  section: OperatorSection;
  techniques: SkillTechnique[];
  techniqueUnitIcons: Record<string, SearchableOperator>;
  techniqueBranchOperators: Record<string, SearchableOperator[]>;
  techniqueGroupOperators: Record<string, SearchableOperator[]>;
  techniqueRelatedOperators: Record<string, { entries: SearchableOperator[]; totalCount: number }>;
}) {
  const words = useTechniqueText();
  const official = useOfficialRecordNames();
  const [expandedTechniqueIndex, setExpandedTechniqueIndex] = useState<number | null>(null);
  const text = useSiteText(OPERATOR_TEXT);
  return (
    <details className={pageStyles.mechanics}>
      <summary>{summary ?? text('mechanics.title')}</summary>
      <div className="op-skill-techniques">
      {techniques.map((t, ti) => {
        const unitData = t.unit ? techniqueUnitIcons[t.unit] : null;
        const branchOps = t.branch ? techniqueBranchOperators[t.branch] : null;
        const umbrellaDefs = getUmbrellaDefinitions(t.name, words);
        const name = talentDisplayName(t.name);
        const title = translate(words.name(name).text);
        const note = techniqueNote(name, t.description);
        const description = note ? words.t(note) : t.description ? translate(words.definition(name, t.description).text) : null;
        if (unitData) {
          return (
            <div key={ti} className="op-skill-technique-block">
              <div className="op-skill-technique-icons-row">
                <Link prefetch={false} href={operatorHref(unitData.name, section)} title={official.operatorName(unitData.name)}>
                  <Image src={getOperatorIconPath(unitData as Operator)} alt={official.operatorName(unitData.name)} width={40} height={40} className="op-skill-technique-unit-icon" />
                </Link>
              </div>
              <p className="op-skill-technique-row">
                <b>{title}</b>
                {description && <span>: {description}</span>}
              </p>
              {umbrellaDefs.map((def, di) => (
                <p key={di} className="op-skill-technique-umbrella-def hint">
                  {def}
                </p>
              ))}
            </div>
          );
        }
        if (t.branch) {
          return (
            <div key={ti} className="op-skill-technique-block">
              <div className="op-skill-technique-icons-row">
                {getBranchIconPath(t.branch) && (
                  <OperatorGameIcon src={getBranchIconPath(t.branch)!} label={official.branchName(t.branch)} size={28} />
                )}
                {branchOps &&
                  branchOps.map((op) => (
                    <Link prefetch={false} key={op.name} href={operatorHref(op.name, section)} title={official.operatorName(op.name)}>
                      <Image src={getOperatorIconPath(op as Operator)} alt={official.operatorName(op.name)} width={32} height={32} className="op-skill-technique-branch-op-icon" />
                    </Link>
                  ))}
              </div>
              <p className="op-skill-technique-row">
                <b>{title}</b>
                {description && <span>: {description}</span>}
              </p>
              {umbrellaDefs.map((def, di) => (
                <p key={di} className="op-skill-technique-umbrella-def hint">
                  {def}
                </p>
              ))}
            </div>
          );
        }
        if (t.group) {
          const groupOps = techniqueGroupOperators[t.group];
          return (
            <div key={ti} className="op-skill-technique-block">
              <div className="op-skill-technique-unit-header">
                {t.name && <b>{title}</b>}
                <span className="hint">{official.factionName(t.group)}</span>
              </div>
              {description && <p className="op-skill-technique-description">{description}</p>}
              {umbrellaDefs.map((def, di) => (
                <p key={di} className="op-skill-technique-umbrella-def hint">
                  {def}
                </p>
              ))}
              {groupOps && groupOps.length > 0 && (
                <div className="op-skill-technique-branch-ops">
                  {groupOps.map((op) => (
                    <Link prefetch={false} key={op.name} href={operatorHref(op.name, section)} title={official.operatorName(op.name)}>
                      <Image src={getOperatorIconPath(op as Operator)} alt={official.operatorName(op.name)} width={32} height={32} className="op-skill-technique-branch-op-icon" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        }
        const related = t.name ? techniqueRelatedOperators[t.name] : undefined;
        const isExpanded = expandedTechniqueIndex === ti;
        return (
          <div key={ti} className={related ? 'op-skill-technique-clickable' : undefined}>
            <p
              className="op-skill-technique-row"
              onClick={related ? () => setExpandedTechniqueIndex(isExpanded ? null : ti) : undefined}
              style={related ? { cursor: 'pointer' } : undefined}
            >
              <b>{title}</b>
              {description && <span>: {description}</span>}
            </p>
            {umbrellaDefs.map((def, di) => (
              <p key={di} className="op-skill-technique-umbrella-def hint">
                {def}
              </p>
            ))}
            {related && isExpanded && (
              <div className="op-skill-technique-related-row">
                {related.entries.map((op) => (
                  <Link prefetch={false} key={op.name} href={operatorHref(op.name, section)} className="op-skill-technique-related-op" aria-label={official.operatorName(op.name)}>
                    <Image src={getOperatorIconPath(op as Operator)} alt={official.operatorName(op.name)} width={40} height={40} />
                  </Link>
                ))}
                <Link prefetch={false}
                  href={`/techniques?q=${encodeURIComponent(t.name || '')}`}
                  className="op-skill-technique-related-more"
                  aria-label={text('mechanics.seeAll', { count: related.totalCount, technique: t.name || '' })}
                >
                  +{related.totalCount - related.entries.length > 0 ? related.totalCount - related.entries.length : ''}
                  <span>{text('mechanics.seeMore')}</span>
                </Link>
              </div>
            )}
          </div>
        );
      })}
      </div>
    </details>
  );
}

function GuideVideoCard({ guide, operatorName }: { guide: EditorialGuideEntry; operatorName: string }) {
  const text = useSiteText(OPERATOR_TEXT);
  const [info, setInfo] = useState<{ title: string; author: string } | null>(null);

  useEffect(() => {
    if (guide.startSeconds !== undefined) return;
    let cancelled = false;
    const cacheKey = `guideVideoInfo:${guide.videoId}`;

    try {
      const cached = window.localStorage.getItem(cacheKey);
      if (cached) {
        setInfo(JSON.parse(cached));
        return;
      }
    } catch {
      /* ignore -- fall through to a normal fetch */
    }

    setInfo(null);
    fetchVideoOEmbedInfo(guide.videoId).then((result) => {
      if (cancelled) return;
      setInfo(result);
      if (result.title) {
        try {
          window.localStorage.setItem(cacheKey, JSON.stringify(result));
        } catch {
          /* storage full or unavailable -- fine, just skip caching this one */
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [guide.videoId, guide.startSeconds]);

  const displayTitle = guide.editorialCaption?.label || info?.title || guide.label || `${operatorName} Guide`;
  const creator = guide.startSeconds !== undefined ? guide.creator : guide.editorialCaption?.creator || info?.author || guide.creator;

  return (
    <a
      href={videoWatchUrl({ videoId: guide.videoId, startSeconds: guide.startSeconds ?? 0 })}
      target="_blank"
      rel="noopener noreferrer"
      className="video-card"
    >
      <div className="video-thumb-wrap">
        <Image src={`https://i.ytimg.com/vi/${guide.videoId}/mqdefault.jpg`} alt={displayTitle} fill sizes="384px" style={{ objectFit: 'cover' }} />
      </div>
      <div className="video-card-copy">
        <p className="video-card-title">{displayTitle}</p>
        {creator && <p className="video-card-meta">{creator}</p>}
        {!!guide.startSeconds && <p className="video-card-meta">{text('guides.startsAt', { time: formatChapterTime(guide.startSeconds) })}</p>}
      </div>
    </a>
  );
}

export default function OperatorDetailPage({ temporary, relatedForms, chibis = {}, summons = [], epTrack, operator, appearances, skinObtainByLabel, synergyMatches, autoSynergyGroups, techniqueUnitIcons, techniqueBranchOperators, techniqueGroupOperators, techniqueRelatedOperators, forms, skillRanges, skillTimings, factionEmblem, artworkCredits, overviewRanges, voiceData, branchRelatedOperators = [], relatedByArtist = {}, relatedByVoiceActor = {}, materialOrder, dynamicArt = {} }: Props) {
  const music = useMusicPlayer();
  const contentUrl = useContentUrl();
  // The game's own names in the reader's language, for the heading and the branch label only:
  // the page's title, address, links and search keep the English name.
  const official = useOfficialRecordNames();
  const appearanceName = useAppearanceName();
  const translatedId = temporary ? null : operator.internalName;
  const draft = useOperatorDraft(translatedId);
  const chrome = useSiteText(CHROME_TEXT);
  const reviewText = useSiteText(REPORT_TEXT);
  const { lang } = useContext(SiteTextContext);
  const nativeName = KNOWN_LANGUAGES.find(language => language.code === draft?.lang)?.nativeName;
  // Comparing the game text keeps the site's controls, guides and recordings unchanged.
  const [original, setOriginal] = useState(false);
  const shownDraft = original ? null : draft;
  const recordText = useOperatorRecordText(translatedId, shownDraft);
  const quotes = useOperatorDraft((lang === 'en' || original) && autoSynergyGroups?.length ? 'synergies' : null, 'en');
  const quoted = useMemo(() => recordTextLookups(null, quotes), [quotes]);
  const story = useOperatorStory(translatedId, shownDraft);
  const profile = operator.review?.official ? story.profile(operator.review.official) : null;
  const text = useSiteText(OPERATOR_TEXT);
  const classWord = useClassWord();
  const techniqueText = useTechniqueText();
  const facilityWord = useFacilityWord();
  // Promotion and file-unlock lines name the operator, its skills and talents in the reader's language.
  const recordLineNames = useMemo<RecordLineNames>(() => ({
    operator: english => official.operatorName(english),
    skill: (english) => {
      const index = getSkillList(operator).findIndex(skill => skill.name === english);
      return index >= 0 ? recordText.skillName(index, english) : english;
    },
    talent: (english) => {
      const index = (operator.talents ?? []).findIndex(talent => talent.name === english);
      return index >= 0 ? recordText.talentName(index, english) : english;
    },
  }), [official, operator, recordText]);
  const recordLines = useRecordLineWords(recordLineNames);
  const ownName = temporary ? null : official.operator(operator.name);
  const ownBranch = official.branch(operator.branch);
  const positionWord = (position: string) => position === 'Melee' || position === 'Ranged' ? text(`position.${position}`) : position;
  const tagRow = (
    <div className="op-sticky-meta op-sticky-tag-row">
      {operator.position && <span className="op-tag-pill op-tag-pill-position">{positionWord(operator.position)}</span>}
      {operatorTagLabels(operator.tags, text).map(([tag, label]) => <span className="op-tag-pill" key={tag}>{label}</span>)}
    </div>
  );
  // The faction emblem is a CSS mask, which has no error event (lib/assets/assetRetry.ts).
  const emblemRef = useRef<HTMLSpanElement>(null);
  const emblem = useAssetUrl(factionEmblem ? contentUrl(factionEmblem) : '', emblemRef);
  const router = useRouter();

  const frameRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const mobile = window.matchMedia('(max-width: 900px)');
    let layoutWidth = window.innerWidth;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const setArtworkHeight = () => {
      if (!mobile.matches) {
        frame.style.removeProperty('--operator-mobile-art-height');
        return;
      }

      // Mobile browsers resize the visible viewport as their address bar hides
      // and returns. Capture the initial visible height as pixels so that normal
      // vertical scrolling cannot resize the artwork underneath the user's finger.
      const visibleHeight = window.visualViewport?.height ?? window.innerHeight;
      frame.style.setProperty('--operator-mobile-art-height', `${Math.min(Math.round(visibleHeight * 0.7), 600)}px`);
    };

    const handleResize = () => {
      const nextWidth = window.innerWidth;
      // Height-only resizes are browser chrome or the on-screen keyboard. A real
      // width change means rotation, split-screen resizing, or a breakpoint change.
      if (Math.abs(nextWidth - layoutWidth) <= 8) return;
      layoutWidth = nextWidth;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(setArtworkHeight, 120);
    };

    const handleBreakpoint = () => {
      layoutWidth = window.innerWidth;
      setArtworkHeight();
    };

    setArtworkHeight();
    window.addEventListener('resize', handleResize, { passive: true });
    mobile.addEventListener('change', handleBreakpoint);
    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
      mobile.removeEventListener('change', handleBreakpoint);
      frame.style.removeProperty('--operator-mobile-art-height');
    };
  }, []);

  // --- Skin carousel state ---
  const [activeIndex, setActiveIndex] = useState(0);
  /** The outfit whose artwork is on screen: it follows activeIndex once that outfit's
   *  picture is in (below). */
  const [shownIndex, setShownIndex] = useState(0);
  /** An outfit whose control the reader is on: its artwork is fetched ahead (below). */
  const [warmIndex, setWarmIndex] = useState<number | null>(null);
  /** The outfits whose artwork is in the browser: fetched ahead, or shown before. */
  const [ready, setReady] = useState<ReadonlySet<number>>(() => new Set([0]));
  const motionOn = !useReducedMotion();
  // Still by default when motion is reduced. An explicit Play still advances
  // outfits, without a wipe or a countdown animation.
  const [rotationChoice, setRotating] = useState<boolean | null>(null);
  const rotating = rotationChoice ?? motionOn;
  const [zooming, setZooming] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState(false);
  /* How the artwork turns (motion.css, the U4 block). The reader's own pick, once its picture
     is in, is cut in along a slanted edge travelling the way it went, the old one cut away
     ahead of it (data-art-turn next or prev), and autoplay's turn the same way, going next; a
     pick shown before its picture came (WARM_WAIT_MS) keeps the quiet cross-fade ('fade'). Nothing at load, or on
     another operator, whose picture just replaces this one. */
  const pickedRef = useRef<number | null>(null);
  /** Autoplay's own turn: cut in going forward like a pick, once its picture is in. */
  const autoTurnRef = useRef(false);
  const [artTurn, setArtTurn] = useState<{ dir: 'next' | 'prev'; wipe: boolean; seq: number; operator: string } | null>(null);
  const artRef = useRef<HTMLDivElement>(null);

  // Client-side navigation to a different operator (e.g. via the header
  // search) re-renders this same page component instead of remounting
  // it, so the carousel state above would otherwise stay wherever it was
  // left on the previous operator's page. Reset it back to the first
  // skin whenever the operator itself changes.
  useEffect(() => {
    setActiveIndex(0);
    setShownIndex(0);
    setWarmIndex(null);
    setReady(new Set([0]));
    setRotating(null);
    setZooming(false);
    setInfoExpanded(false);
    setArtTurn(null);
  }, [operator.name]);

  useEffect(() => {
    if (!motionOn) setRotating(value => value === true ? null : value);
  }, [motionOn]);
  // The wipe's edge leans 12deg whatever the pane's shape: its run over the pane's height.
  function leanArt() {
    const pane = artRef.current;
    if (pane) pane.style.setProperty('--art-lean', `${(pane.clientHeight * Math.tan(Math.PI / 15)).toFixed(1)}px`);
  }
  const advanceArt = useCallback(() => {
    pickedRef.current = null;
    autoTurnRef.current = true;
    leanArt();
    setActiveIndex(index => (index + 1) % appearances.length);
  }, [appearances.length]);
  useEffect(() => {
    if (!rotating || motionOn || appearances.length <= 1) return;
    const timer = setInterval(advanceArt, 8000);
    return () => clearInterval(timer);
  }, [rotating, motionOn, appearances.length, advanceArt, operator.name]);

  /* Only the outfit on screen is fetched at load (the picker's thumbnails are its 320px
     renditions, not the artwork). Another outfit's artwork is fetched just before it is
     shown, into a hidden copy inside the artwork's box (`warm`, which sizes nothing):
     when the reader points at, focuses or presses the control that would show it (an
     arrow, for its neighbour that way; a thumbnail or dot, for its own), and when it is
     picked (a click, a key, autoplay's turn). The picture on screen stays until the
     picked one is in, or for WARM_WAIT_MS at most, as a new src on any image does
     (lib/ui/imageArrival.ts), so the cross-fade never fades to an empty frame. */
  useEffect(() => {
    setReady((was) => (was.has(shownIndex) ? was : new Set(was).add(shownIndex)));
  }, [shownIndex]);
  useEffect(() => {
    if (activeIndex === shownIndex || !ready.has(activeIndex)) return;
    const auto = autoTurnRef.current;
    autoTurnRef.current = false;
    setShownIndex(activeIndex);
    setArtTurn(turn => ({ dir: auto ? 'next' : turnDirection(shownIndex, activeIndex, appearances.length), wipe: auto || pickedRef.current === activeIndex, seq: (turn?.seq ?? 0) + 1, operator: operator.name }));
  }, [activeIndex, shownIndex, ready, appearances.length, operator.name]);
  useEffect(() => {
    if (activeIndex === shownIndex) return;
    const timer = setTimeout(() => {
      autoTurnRef.current = false;
      setShownIndex(activeIndex);
      setArtTurn(turn => ({ dir: turnDirection(shownIndex, activeIndex, appearances.length), wipe: false, seq: (turn?.seq ?? 0) + 1, operator: operator.name }));
    }, WARM_WAIT_MS);
    return () => clearTimeout(timer);
  }, [activeIndex, shownIndex, appearances.length, operator.name]);

  function selectAppearance(index: number) {
    pickedRef.current = index;
    autoTurnRef.current = false;
    leanArt();
    setRotating(false);
    setActiveIndex(index);
  }

  /** What the artwork, its caption, its zoom and its credits show: the outfit on screen. */
  const shownAppearance = appearances[shownIndex];
  /* Only this operator's turn: the reset above runs after the first paint of another
     operator, which would otherwise start its picture on the last turn's wipe. */
  const shownTurn = motionOn && artTurn?.operator === operator.name ? artTurn : null;
  const artMotion = shownTurn ? (shownTurn.wipe ? shownTurn.dir : 'fade') : undefined;
  const warmTarget = activeIndex !== shownIndex ? activeIndex : warmIndex !== null && warmIndex !== shownIndex ? warmIndex : null;
  const warmAppearance = warmTarget !== null ? appearances[warmTarget] : null;
  const [prevAppearance, setPrevAppearance] = useState<Appearance | null>(null);
  const prevAppearanceRef = useRef<Appearance | null>(null);
  const imageTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Before paint, so the outgoing picture is under the incoming one from the turn's first frame.
  useClientLayoutEffect(() => {
    if (prevAppearanceRef.current !== null && prevAppearanceRef.current.label !== shownAppearance?.label) {
      setPrevAppearance(prevAppearanceRef.current);
      if (imageTimeoutRef.current) clearTimeout(imageTimeoutRef.current);
      // The turn's marks go with the outgoing picture, so nothing replays the wipe later.
      imageTimeoutRef.current = setTimeout(() => {
        setPrevAppearance(null);
        setArtTurn(null);
      }, 450);
    }
    prevAppearanceRef.current = shownAppearance || null;
    return () => {
      if (imageTimeoutRef.current) clearTimeout(imageTimeoutRef.current);
    };
  }, [shownAppearance]);

  // Each section keeps its controls mounted while only the selected one is visible.
  const availableSections: { key: SectionKey; label: string }[] = [];
  const skillList = useMemo(() => getSkillList(operator), [operator]);
  // Show the recorded mastery and priority beside every recommended skill tab.
  const showRecommendations = skillList.some(skill => skill.recommendation?.some(hasMasteryPriority));
  const skillCost = useMemo(() => getSkillCost(operator), [operator]);
  const priorityGuideGroups = useMemo(() => masteryPriorityGroups(skillList,
    index => skillList[index].icon || getSkillIconPath(operator.name, skillList[index].name)), [skillList, operator.name]);
  // The written explanations in the reader's language, where a translation of the very English shown exists.
  const guideText = useGuideText(operator.internalName, skillList.some(skill => skill.recommendation?.some(entry => entry.explanation?.trim())));

  if (operator.stats?.phases.length) availableSections.push({ key: 'stats', label: text('section.stats') });
  if (skillList.length > 0) availableSections.push({ key: 'skills', label: text('section.skills') });
  if (operator.talents && operator.talents.length > 0) availableSections.push({ key: 'talents', label: text('section.talents') });
  if (!temporary) availableSections.push({ key: 'community', label: text('section.community') });
  if (operator.modules?.some(module => module.type !== 'Original')) availableSections.push({ key: 'modules', label: text('section.modules') });
  if (operator.synergies && operator.synergies.length > 0) availableSections.push({ key: 'synergy', label: text('section.synergy') });
  else if (autoSynergyGroups && autoSynergyGroups.length > 0) availableSections.push({ key: 'synergy', label: text('section.synergy') });
  if (operator.potential?.levels?.length > 0) availableSections.push({ key: 'potential', label: text('section.potential') });
  if (operator.baseSkills && operator.baseSkills.length > 0) availableSections.push({ key: 'baseSkills', label: text('section.baseSkills') });
  if (operator.characterInfo || operator.basicInfo || operator.physicalExam || operator.review?.official) {
    availableSections.push({ key: 'characterInfo', label: text('section.profile') });
  }
  if (operator.files?.length) availableSections.push({ key: 'files', label: text('section.files') });
  if (voiceData?.lines.length) availableSections.push({ key: 'voiceLines', label: text('section.voiceLines') });
  if (operator.guides?.length) availableSections.push({ key: 'guides', label: text('section.guides') });
  if (priorityGuideGroups.length) availableSections.push({ key: 'mastery', label: text('section.mastery') });
  if (operator.promotion?.length) availableSections.push({ key: 'promotion', label: text('section.promotion') });
  const sectionOrder: SectionKey[] = ['stats', 'skills', 'talents', 'community', 'mastery', 'modules', 'promotion', 'potential', 'baseSkills', 'synergy', 'characterInfo', 'files', 'voiceLines', 'guides'];
  availableSections.sort((a, b) => sectionOrder.indexOf(a.key) - sectionOrder.indexOf(b.key));
  const [activeSection, setActiveSection] = useState<OperatorSection>('overview');
  const [nearSynergy, setNearSynergy] = useState<string | null>(null);
  const showQuotes = !!autoSynergyGroups?.length && (activeSection === 'synergy' || nearSynergy === operator.name);
  const synergyBook = useQuotedEffects(null, !original && showQuotes);
  const synergyFallback = quotes ? quoted : recordText;
  const [voicePackRequest, setVoicePackRequest] = useState<{ id: string; request: number }>();
  const hasSection = (key: OperatorSection) => availableSections.some(section => section.key === key);
  const sectionVisible = hasSection;
  const navigationRef = useRef<HTMLDivElement>(null);

  const areaRef = useRef<HTMLDivElement>(null);
  function jumpToSection(view: string, focusPanel = false) {
    const aliases: Record<string, string> = { gameplay: 'skills', upgrades: 'skills', profile: 'characterInfo', appearance: 'artwork' };
    const requested = aliases[view] ?? view;
    const key = requested === 'artwork' ? 'overview'
      : requested === 'mastery' && !hasSection('mastery') ? 'skills' : requested;
    // A hash the page has no name for, or a section this operator does not have, changes nothing.
    if (!isOperatorSection(key) || (key !== 'overview' && !hasSection(key))) return;
    requestAnimationFrame(() => {
      const panel = areaRef.current;
      const target = document.getElementById(`operator-${requested === 'artwork' ? 'artwork' : key}`);
      if (!panel || !target) return;
      setActiveSection(requested === 'artwork' && window.matchMedia('(max-width: 900px)').matches ? 'artwork' : key);
      if (requested === 'artwork') {
        panel.scrollTop = 0;
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      } else if (getComputedStyle(panel).overflowY === 'auto') {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        panel.scrollTo({ top: panel.scrollTop + target.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12, behavior: 'instant' as ScrollBehavior });
      } else {
        const navHeight = navigationRef.current?.getBoundingClientRect().height ?? 0;
        const siteNavHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 52;
        window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - navHeight - siteNavHeight - 12, behavior: 'instant' as ScrollBehavior });
      }
      if (focusPanel) {
        target.focus({ preventScroll: true });
        // The reader asked for this section: say which box it is (lib/ui/landed.ts).
        if (target.hasAttribute('data-operator-section')) markLanded(target);
      }
    });
  }

  function selectView(view: string, focusPanel = false) {
    jumpToSection(view, focusPanel);
    if (window.location.hash !== `#${view}`) {
      void router.push(`${router.asPath.split('#')[0]}#${view}`, undefined, { shallow: true, scroll: false }).catch(error => {
        // A later section selection may supersede this shallow navigation.
        if (!error.cancelled) throw error;
      });
    }
  }

  const sectionGroups = [
    { label: text('group.abilities'), keys: ['overview', 'stats', 'skills', 'talents', 'community'] },
    { label: text('group.upgrades'), keys: ['mastery', 'modules', 'promotion', 'potential'] },
    { label: text('group.more'), keys: ['baseSkills', 'synergy', 'characterInfo', 'files', 'voiceLines', 'guides'] },
  ] as const;

  useEffect(() => {
    const header = navigationRef.current;
    const details = header?.parentElement;
    if (!header || !details) return;
    const updateHeaderHeight = () => {
      details.style.setProperty('--operator-panel-header-h', `${header.getBoundingClientRect().height}px`);
    };
    updateHeaderHeight();
    const observer = new ResizeObserver(updateHeaderHeight);
    observer.observe(header);
    window.addEventListener('resize', updateHeaderHeight);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateHeaderHeight);
      details.style.removeProperty('--operator-panel-header-h');
    };
  }, [operator.name]);

  useEffect(() => {
    const panel = areaRef.current;
    if (!panel) return;
    panel.scrollTop = 0;
    if (getComputedStyle(panel).overflowY === 'auto') window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    const syncHash = () => jumpToSection(window.location.hash.slice(1) || 'overview');
    if (window.location.hash) syncHash();
    else setActiveSection('overview');
    window.addEventListener('hashchange', syncHash);
    window.addEventListener('popstate', syncHash);
    router.events.on('hashChangeComplete', syncHash);

    // Scrolling only updates the highlight. It never changes history or moves focus.
    let frame = 0;
    let requestedQuotes = false;
    const updateSection = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const internalScroll = getComputedStyle(panel).overflowY === 'auto';
        const artwork = document.getElementById('operator-artwork');
        const siteNavHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 52;
        if (!internalScroll && window.matchMedia('(max-width: 900px)').matches
          && artwork && artwork.getBoundingClientRect().bottom > siteNavHeight + 16) {
          setActiveSection('artwork');
          return;
        }
        const edge = (internalScroll ? panel.getBoundingClientRect().top
          : navigationRef.current?.getBoundingClientRect().bottom ?? 52) + 16;
        const sections = Array.from(panel.querySelectorAll<HTMLElement>('[data-operator-section]'));
        const scrollRoot = internalScroll ? panel : document.documentElement;
        const viewportHeight = internalScroll ? panel.clientHeight : window.innerHeight;
        const scrollTop = internalScroll ? panel.scrollTop : window.scrollY;
        const atEnd = scrollRoot.scrollHeight > viewportHeight && scrollRoot.scrollHeight - viewportHeight - scrollTop <= 2;
        // A section starts entering the viewport before its tab becomes
        // active. Reuse this tracker to fetch its shared quotes once.
        if (!requestedQuotes) {
          const synergy = sections.find(item => item.dataset.operatorSection === 'synergy');
          if (synergy && synergy.getBoundingClientRect().top <= window.innerHeight + 240) {
            requestedQuotes = true;
            setNearSynergy(operator.name);
          }
        }
        const current = atEnd ? sections[sections.length - 1]
          : sections.filter(section => section.getBoundingClientRect().top <= edge).pop() ?? sections[0];
        const section = current?.dataset.operatorSection;
        if (section && isOperatorSection(section)) setActiveSection(section);
      });
    };
    panel.addEventListener('scroll', updateSection, { passive: true });
    window.addEventListener('scroll', updateSection, { passive: true });
    window.addEventListener('resize', updateSection);
    const observer = new ResizeObserver(updateSection);
    if (panel.firstElementChild) observer.observe(panel.firstElementChild);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      panel.removeEventListener('scroll', updateSection);
      window.removeEventListener('scroll', updateSection);
      window.removeEventListener('resize', updateSection);
      window.removeEventListener('hashchange', syncHash);
      window.removeEventListener('popstate', syncHash);
      router.events.off('hashChangeComplete', syncHash);
    };
  // The section catalogue is derived from this operator and is otherwise stable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operator.name, router.events]);

  // Skill effects, timings and upgrade costs share one selection.
  const [activeSkillIndex, setActiveSkillIndex] = useState(0);
  /* The reader's last skill switch, for the title's handoff and the detail's cue (motion.css,
     the U4 block): `from` is the title leaving, set only by a switch and cleared once it has
     gone, and the marks go with it, so nothing plays at load, on another operator, or again
     when a box is shown anew. */
  const [skillTurn, setSkillTurn] = useState<{ from: number | null; dir: 'next' | 'prev'; rev: number }>({ from: null, dir: 'next', rev: 0 });
  function pickSkill(index: number) {
    if (index === activeSkillIndex) return;
    setSkillTurn(turn => ({ from: activeSkillIndex, dir: index > activeSkillIndex ? 'next' : 'prev', rev: turn.rev + 1 }));
    setActiveSkillIndex(index);
  }
  useEffect(() => {
    if (skillTurn.from === null) return;
    const timer = setTimeout(() => setSkillTurn(turn => (turn.rev === skillTurn.rev ? { ...turn, from: null } : turn)), 500);
    return () => clearTimeout(timer);
  }, [skillTurn.from, skillTurn.rev]);
  const activeSkill = skillList[activeSkillIndex];
  /* This operator's skill ranges, keyed by slot as a string, from getStaticProps. Only
     the skills that change the range are in it, so a miss means "no change". */
  const skillRange = skillRanges?.[String(activeSkillIndex + 1)] ?? null;

  const skillSteps = useMemo(() => {
    if (!activeSkill) return [];
    return [...activeSkill.levels].sort((a, b) => {
      const av = a.mastery != null ? 7 + a.mastery : a.level || 0;
      const bv = b.mastery != null ? 7 + b.mastery : b.level || 0;
      return av - bv;
    });
  }, [activeSkill]);
  // Keep the chosen level across skills; operators without Mastery stop at Lv7.
  const [preferredStepIndex, setActiveStepIndex] = useState(9);
  const activeStepIndex = Math.min(preferredStepIndex, Math.max(0, skillSteps.length - 1));
  const [showTotal, setShowTotal] = useState(false);
  const [showModuleTotal, setShowModuleTotal] = useState(false);
  const activeStep = skillSteps[activeStepIndex];
  const skillRow = activeSkill && activeStep ? activeSkill.levels.indexOf(activeStep) : -1;
  const skillDescription = activeStep ? recordText.skillLevel(activeSkillIndex, skillRow, activeStep.description) : null;
  const nativeSkill = !!activeSkill && recordText.native.skill(activeSkillIndex, skillRow, activeSkill.recoveryType, activeSkill.activationType);
  const recovery = recordText.control(activeSkill?.recoveryType);
  const timingIndex = activeStep?.mastery != null ? 6 + activeStep.mastery : (activeStep?.level ?? 1) - 1;
  const skillTiming = getSkillTiming(activeStep, activeSkill, skillTimings[activeSkillIndex]?.[timingIndex]);

  /* What the slider is currently on, for the grid's tooltip: "M1", or "Level 3". */
  const activeStepLabel = activeStep
    ? (activeStep.mastery != null ? text('skills.mastery', { mastery: activeStep.mastery }) : text('skills.levelName', { level: activeStep.level ?? '—' }))
    : null;

  /**
   * The range this skill has AT THE LEVEL BEING SHOWN, which is not always its last
   * one: Mayer's Bionic Device covers only her own tile until M1, and Swire's Command
   * and Dispatch widens at plain level 7. The page used to draw the final range beside
   * every level's description, so those four skills read wrong for the first seven.
   *
   * Found by the level's own position rather than by the slider's -- 0-6 are levels 1-7
   * and 7-9 are M1-M3, which is how the build script indexes levelRangeIds. The slider
   * index would be the same number today, but only because our record happens to list
   * the levels in that order and hold as many of them as the gamedata does; the level's
   * own number says what it means, and build-skill-ranges.mjs fails the build if the two
   * sides ever disagree about how many there are.
   */
  const activeSkillRange = useMemo(() => {
    if (!skillRange || !activeStep) return null;
    const idx = activeStep.mastery != null ? 6 + activeStep.mastery : (activeStep.level ?? 1) - 1;
    const ids = skillRange.levelRangeIds;
    if (!ids.length) return null;
    const id = ids[Math.min(Math.max(idx, 0), ids.length - 1)];
    return (id && skillRange.grids[id]) || null;
  }, [skillRange, activeStep]);

  function costForStep(): CostGroup | null {
    if (!activeStep) return null;

    if (!showTotal) {
      // Separate view: just this step's own cost.
      if (activeStep.mastery != null) {
        if (activeStep.mastery === 1) return activeSkill?.cost?.m1 || null;
        if (activeStep.mastery === 2) return activeSkill?.cost?.m2 || null;
        if (activeStep.mastery === 3) return activeSkill?.cost?.m3 || null;
        return null;
      }
      if (activeStep.level != null && skillCost) {
        return skillCost[String(activeStep.level)] || null;
      }
      return null;
    }

    // Cumulative view: sum every step from level 2 up through the
    // currently viewed step (levels 2-7 are shared skillCost, mastery
    // 1-3 are this skill's own cost).
    const stepsUpToActive = skillSteps.slice(0, activeStepIndex + 1);
    const groups: (CostGroup | null | undefined)[] = [];
    for (const step of stepsUpToActive) {
      if (step.mastery != null) {
        if (step.mastery === 1) groups.push(activeSkill?.cost?.m1);
        else if (step.mastery === 2) groups.push(activeSkill?.cost?.m2);
        else if (step.mastery === 3) groups.push(activeSkill?.cost?.m3);
      } else if (step.level != null && step.level >= 2 && skillCost) {
        groups.push(skillCost[String(step.level)]);
      }
    }
    return sumCostGroups(groups);
  }

  // Module selection and cost scope.
  const modules = (operator.modules || []).filter((m) => m.type !== 'Original');
  const [activeModuleIndex, setActiveModuleIndex] = useState<number | null>(modules.length > 0 ? 0 : null);
  const [activeModuleStage, setActiveModuleStage] = useState(0);
  const [showMission, setShowMission] = useState(false);

  useEffect(() => {
    setActiveSkillIndex(0);
    setSkillTurn({ from: null, dir: 'next', rev: 0 });
    setActiveStepIndex(9);
    setActiveModuleIndex(operator.modules?.some(module => module.type !== 'Original') ? 0 : null);
    setActiveModuleStage(0);
    setShowMission(false);
  }, [operator.name, operator.modules]);

  function selectModule(i: number) {
    setActiveModuleIndex(i);
    setActiveModuleStage(0);
    setShowMission(false);
  }

  const sourceModule = activeModuleIndex != null ? modules[activeModuleIndex] : null;
  const activeModule = sourceModule ? recordText.module(sourceModule) : null;
  const activeStage = activeModule?.stages[activeModuleStage];
  /* A module line's label in the reader's words. The record's English label stays the key the
     stages merge by (getModuleStageEffects); its talent name is the client's where paired. */
  const moduleEffectLabel = (label: string) => {
    const effect = moduleEffectKind(label);
    return effect ? text(`modules.effect.${effect.kind}`, { name: effect.name ? recordText.moduleTalentName(effect.name) : '' }) : label;
  };
  const baseModuleRange = overviewRanges.at(-1)?.range;
  const moduleRangeChange = activeStage?.attackRange;
  const activeModuleRange = baseModuleRange && moduleRangeChange
    ? applyModuleAttackRange(baseModuleRange, moduleRangeChange)
    : null;
  const moduleRangeLabel = moduleRangeChange && 'grid' in moduleRangeChange && moduleRangeChange.whileSkillActive
    ? text('modules.rangeActive')
    : text('modules.range');

  function costForModuleStage(): CostGroup | null {
    if (!activeStage) return null;
    if (!showModuleTotal) return activeStage.cost || null;
    const stagesUpToActive = activeModule!.stages.slice(0, activeModuleStage + 1);
    return sumCostGroups(stagesUpToActive.map((s) => s.cost));
  }

  /* The reader's clock to the minute (the label counts minutes at its finest): a second-by-
     second tick re-rendered this whole page every second, for every operator. */
  const releaseClock = useReaderValue<number | null>(null, (readerMs) => readerMs, { tickMs: 60_000, onFocus: true });
  const releaseLabel = releaseClock === null ? null : operatorReleaseLabel(operator, releaseClock);

  const recruitment = temporary ? `${text('temporary.filter')} · ${temporary.mode}` : null;
  const welfareInfo = getWelfareInfo(operator.howToObtain);
  const howToObtainDisplay =
    typeof operator.howToObtain === 'string'
      ? operator.howToObtain
      : operator.howToObtain
      ? Object.entries(operator.howToObtain)
          .filter(([k, v]) => v === 'Yes' || (k === 'Welfare' && typeof v === 'object' && v !== null))
          .map(([k]) => (k === 'Welfare' && welfareInfo ? text('page.welfare', { unlock: welfareInfo['Unlock Type'], location: welfareInfo['Unlock Location'] })
            : Object.hasOwn(OBTAIN_KEYS, k) ? text(OBTAIN_KEYS[k]) : k))
          .join(', ') || null
      : null;
  // Every promotion's trait where it changes (Pudding jumps to 3 enemies, 4 from Elite 2).
  const traitLines = traitPhases(recordText.trait(operator.trait));
  const needsReviewCredit = !!operator.review?.official && !story.nativeProfile;
  const needsTraitCredit = !recordText.native.trait(operator.trait);


  /* What a tab, a search result and a share card say about this operator. The picture is the
     default appearance, not the one the reader has picked: a card is fetched by someone else. */
  const metaDescription = temporary
    ? [temporary.name, text('temporary.filter'), temporary.mode, `${temporary.rarity}★ ${temporary.profession}`, temporary.branch, operator.trait].filter(Boolean).join(' · ')
    : `${operator.name}, ${operator.rarity ? `a ${operator.rarity}★ ` : 'an '}${[operator.class, operator.branch].filter(Boolean).join(' · ') || 'operator'} in Arknights: skills, talents, modules, base skills, outfits and voice lines.`;
  const metaPath = operatorHref(operator.name, null);
  const metaImage = appearances[0]?.fullPath ?? null;
  // IS uses square canvases. Stronghold artwork and the portrait fallback are tall.
  const squareArt = temporary?.mode === 'Integrated Strategies' && metaImage !== appearances[0]?.iconPath;
  const metaPicture = metaImage ? (/^https?:\/\//.test(metaImage) ? metaImage : contentUrl(metaImage)) : null;
  return (
    <CombatKeywords keywords={operator.combatKeywords} marks={recordText.marks}>
      <PageMeta title={operator.name} description={metaDescription} path={metaPath} image={metaImage}
        jsonLd={operatorJsonLd({ name: operator.name, description: metaDescription, path: metaPath, image: metaPicture })} />
      {/* The frame is the viewport under the nav: the header, then the workspace
          (artwork | information) filling what is left, so on a desktop the page itself
          never scrolls and the information panel scrolls inside it. */}
      <div className={`${pageStyles.frame}${infoExpanded ? ` ${pageStyles.infoExpanded}` : ''}`} ref={frameRef}>
      <PageHeader slim eyebrow={<>{text('page.eyebrow')} <Link prefetch={false} href={temporary ? '/operators?obtain=temporary' : '/operators'}
        onNavigate={event => {
          // A roster search and ownership choice are in its URL, not in saved preferences.
          const previous = previousPage();
          if (!previous?.startsWith('/operators?')) return;
          event.preventDefault();
          restoreScrollOnReturn(previous);
          void router.push(previous);
        }}>{temporary ? text('temporary.title') : text('page.roster')}</Link></>}
        title={ownName ? <span lang={official.lang}>{ownName}</span> : temporary?.name ?? operator.name} actions={<OperatorSearch section={activeSection} />} />

      <main className={pageStyles.page} onClick={(event) => {
        const link = (event.target as HTMLElement).closest('a[href^="#"]');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        selectView(link.getAttribute('href')!.slice(1), true);
      }}>
          <section id="operator-artwork" tabIndex={-1} aria-label={text('page.artwork')} className={pageStyles.gallery} data-square-art={squareArt || undefined}>
            <div className="op-carousel-main" ref={artRef}>
              {factionEmblem && <span ref={emblemRef} aria-hidden="true" className={pageStyles.artworkEmblem} style={{ maskImage: cssUrl(emblem), WebkitMaskImage: cssUrl(emblem) }} />}
              {warmAppearance?.fullPath && (
                <div key={`warm-img-${warmAppearance.label}`} className="op-carousel-main-img op-carousel-warm" aria-hidden="true">
                  <ResponsiveSkinArtwork src={warmAppearance.fullPath} alt="" fill sizes={ARTWORK_SIZES}
                    onLoad={() => setReady((was) => (was.has(warmTarget!) ? was : new Set(was).add(warmTarget!)))} />
                </div>
              )}
              {motionOn && prevAppearance?.fullPath && (
                <div key={`prev-img-${prevAppearance.label}`} className="op-carousel-main-img op-carousel-img-exit" data-art-turn={artMotion}>
                  <ResponsiveSkinArtwork src={prevAppearance.fullPath} alt={prevAppearance.label} fill sizes={ARTWORK_SIZES} />
                </div>
              )}
              {shownAppearance?.fullPath ? (
                <button
                  type="button"
                  className="op-carousel-main-btn"
                  aria-label={text('page.enlarge', { operator: ownName ?? operator.name, outfit: shownAppearance ? appearanceName(shownAppearance.label, operator.name) : '' })}
                  onClick={() => {
                    setRotating(false);
                    setZooming(true);
                  }}
                >
                  <div key={`current-img-${shownAppearance.label}`} className="op-carousel-main-img op-carousel-img-enter" data-art-turn={artMotion}>
                    {/* The page's hero (its LCP): fetched at once and first. */}
                    <ResponsiveSkinArtwork src={shownAppearance.fullPath} alt={temporary?.name ?? appearanceName(shownAppearance.label, operator.name)} fill priority sizes={ARTWORK_SIZES} />
                  </div>
                </button>
              ) : (
                <div className="op-carousel-main-empty">{text('page.noImage')}</div>
              )}
              {prevAppearance && shownTurn?.wipe && <span key={shownTurn.seq} className="op-carousel-glint" data-art-glint={shownTurn.dir} aria-hidden="true" />}
            </div>

            {!temporary && <>
              <OperatorChibi key={`chibi-${operator.name}`} voiceData={voiceData} appearance={shownAppearance?.label ?? 'Base'} onOpen={() => setRotating(false)} models={chibis[shownAppearance?.label ?? ''] ?? null} label={`${operator.name} — ${shownAppearance?.label ?? ''}`} />
              <div className={pageStyles.artworkCaptionRow}>
                <OperatorArtworkCaption operator={operator.name} appearances={appearances} activeIndex={shownIndex} prices={skinObtainByLabel} />
                {epTrack && <button type="button" className="ghost btn-sm" title={epTrack.title} disabled={music.excludeCopyrighted && hasMusicClaimRisk({ id: epTrack.id, copyright: epTrack.copyright }, music.streamSafe)} onClick={() => music.playFirst(epTrack.id)}>{text('page.playEp')}</button>}
              </div>
              <OperatorAppearancePicker key={operator.name} operator={operator.name} appearances={appearances} activeIndex={activeIndex}
                onSelect={selectAppearance} onWarm={setWarmIndex} rotating={rotating} onRotationChange={setRotating}
                countdown={rotating && motionOn && appearances.length > 1 ? { key: `${operator.name}:${activeIndex}`, end: advanceArt } : null} />
            </>}
          </section>

          <div className={pageStyles.splitRail}>
            <button type="button" aria-pressed={infoExpanded}
              aria-label={infoExpanded ? text('page.restoreBalance') : text('page.widenInfo')}
              title={infoExpanded ? text('page.restoreWidth') : text('page.widenPanel')}
              onClick={() => setInfoExpanded(value => !value)}>
              <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d={infoExpanded ? 'M7 4l6 6-6 6' : 'M13 4l-6 6 6 6'} />
              </svg>
            </button>
          </div>

          <div className={pageStyles.details}>
          <div ref={navigationRef} className={pageStyles.panelHeader}>
          <div className={pageStyles.hero}>
            <div className={pageStyles.identity}>
            <div className="op-header-flex">
              <div className="op-header-text">
                <div className="op-name-row">
                  <div className="op-sticky-meta">
                    {operator.rarity ? <Rarity n={rarityLevel(operator.rarity)} format="stars" /> : null}
                    {getClassIconPath(operator.class) && (
                      <span className={pageStyles.classLabel}><OperatorGameIcon src={getClassIconPath(operator.class)!} label={classWord(operator.class) || text('page.class')} size={20} /><span>{classWord(operator.class)}</span></span>
                    )}
                    {getBranchIconPath(operator.branch) && (
                      <OperatorRelationPopover label={ownBranch ?? (operator.branch || text('page.branch'))} title={text('page.branchOthers', { branch: ownBranch ?? operator.branch ?? '' })} operators={branchRelatedOperators} section={activeSection}>
                        <span className={pageStyles.classLabel}><OperatorGameIcon src={getBranchIconPath(operator.branch)!} label={ownBranch ?? (operator.branch || text('page.branch'))} size={20} /><span lang={ownBranch ? official.lang : undefined}>{ownBranch ?? operator.branch}</span></span>
                      </OperatorRelationPopover>
                    )}
                  </div>
                  <nav className={pageStyles.sectionMenu} aria-label={text('page.sections')}>
                    <StyledSelect label={text('page.jumpTo')} align="end" value={activeSection}
                      options={[
                        { value: 'artwork', label: text('section.artwork') },
                        ...sectionGroups.flatMap(group => group.keys.flatMap(key => {
                          const section = key === 'overview' ? { key, label: text('section.overview') } : availableSections.find(item => item.key === key);
                          return section ? [{ value: section.key, label: section.label, group: group.label }] : [];
                        })),
                      ]}
                      onChange={view => selectView(view, true)} />
                  </nav>
                </div>

                {recruitment && <span className="hint">{recruitment}</span>}

                {draft && nativeName && Object.keys(draft.text).length > 0 && (
                  <SegmentedControl label={chrome('settings.language')} value={original ? 'en' : draft.lang} onChange={lang => setOriginal(lang === 'en')}
                    options={[
                      { value: draft.lang, label: <span lang={draft.lang}>{nativeName} · AI</span> },
                      { value: 'en', label: <span lang="en">English</span> },
                    ]} />
                )}

                {recordText.edited && <span className="sub">{reviewText('edited')}</span>}

                {/* Amiya's class forms. Real navigations rather than a tab, because each
                    form is its own page with its own skills, talents and modules -- so a
                    reader can link someone straight to the Guard. Every form is a link,
                    the current one too, marked by aria-current (below). */}
                {forms && forms.length > 1 && (
                  <nav className="tabs op-form-switch" aria-label={text('page.classForms', { operator: official.operatorName(operator.name.replace(/ \(.*\)$/, '')) })}>
                    <span className="visually-hidden">{text('page.class')}</span>
                    {forms.map((f) => {
                      const isCurrent = f.name === operator.name;
                      const icon = getClassIconPath(FORM_CLASS[f.label] ?? f.label);
                      const inner = (
                        <>
                          {icon && <OperatorGameIcon src={icon} label={f.label} size={26} />}
                          <span className="visually-hidden">{f.label}</span>
                        </>
                      );
                      /* All three stay links, with aria-current marking the one you are
                         on: the site's tab look on links (.tabs / .tab), as the Terminal
                         bar and the game switcher use it -- teal and underlined when
                         current. A self-link in a nav is the ordinary pattern for this. Each
                         form opens at the section the reader is on, as any move from one
                         operator to another does (operatorHref). */
                      return (
                        <Link
                          key={f.name}
                          prefetch={false}
                          href={operatorHref(f.name, activeSection)}
                          className="tab"
                          aria-current={isCurrent ? 'page' : undefined}
                        >
                          {inner}
                        </Link>
                      );
                    })}
                  </nav>
                )}
              </div>

            </div>

            </div>
          </div>
          </div>
          <div id="operator-detail-panel" ref={areaRef} className={pageStyles.area}>
            <div className={pageStyles.content}>
            {(
              <section id="operator-overview" data-operator-section="overview" tabIndex={-1} className={`op-section ${pageStyles.overview}`} aria-label={text('section.overview')}>
                <h2>{text('section.overview')}</h2>
                <TranslationNote region={operator.sourceRegion} native={!needsReviewCredit && !needsTraitCredit}
                  credit={(needsReviewCredit ? operator.translationCredits?.review : undefined) ?? (needsTraitCredit ? operator.translationCredits?.trait : undefined)}
                  text={[needsReviewCredit && operator.review?.official, needsTraitCredit && operator.trait]} />
                <div>
                  {temporary && <>
                    <b>{text(`temporary.${temporary.group}`)}</b>
                    {temporary.vouchers && <p className={pageStyles.obtain}>{text('temporary.vouchers')} · {temporary.vouchers.map(v => classWord(v)).join(', ')}</p>}
                    {temporary.additionalModes && <p className={pageStyles.obtain}>{text('temporary.also')} · {temporary.additionalModes.join(', ')}</p>}
                    {!skillList.length && !operator.talents?.length && <p className={pageStyles.obtain}>{text('temporary.none')}</p>}
                  </>}
                  {profile && <p className={pageStyles.review} lang={profile.lang}>{highlightStats(profile.text)}</p>}
                  {overviewRanges.length > 0 && <div className={pageStyles.range}><OperatorAttackRange key={operator.internalName ?? operator.name} ranges={overviewRanges} /></div>}
                  {traitLines.length > 0 && <p className={pageStyles.trait}><OperatorTraitLines lines={traitLines} highlight /></p>}
                  {tagRow}
                  {howToObtainDisplay && <p className={pageStyles.obtain}>{howToObtainDisplay}</p>}
                  {!!relatedForms?.length && <nav className={pageStyles.obtain} aria-label={text('temporary.forms')}>
                    <b>{text('temporary.forms')}</b>
                    {relatedForms.map(form => <span key={form.page}> · <Link prefetch={false} href={operatorHref(form.page, activeSection)}>{form.label}</Link></span>)}
                  </nav>}
                  <OperatorCredits
                    artwork={artworkCredits[shownAppearance?.label ?? 'Base'] ?? artworkCredits.Base}
                    variants={Object.values(artworkCredits)}
                    voicePacks={voiceData?.packs}
                    onVoiceLines={voiceData?.lines.length ? pack => { setVoicePackRequest(previous => ({ id: pack ?? '', request: (previous?.request ?? 0) + 1 })); selectView('voiceLines', true); } : undefined}
                    relatedByArtist={relatedByArtist}
                    relatedByVoiceActor={relatedByVoiceActor}
                  />
                </div>
              </section>
            )}
            {operator.stats?.phases.length ? (
              <div id="operator-stats" data-operator-section="stats" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <OperatorStatsPanel key={`stats-${operator.name}`} stats={operator.stats} modules={operator.modules} temporary={!!temporary} />
                {summons.length > 0 && (
                  /* Folded by default: the operator's own numbers are what the tab opens on; the
                     summon's wait a click away, in the same stat block (OperatorSummons). */
                  <section className="op-section" aria-label={text('summons.title')}>
                    <details className={pageStyles.mechanics}>
                      <summary>{text('summons.title')}</summary>
                      <OperatorSummons key={operator.name} summons={summons} recordText={recordText} />
                    </details>
                  </section>
                )}
              </div>
            ) : null}

            {sectionVisible('skills') && (
              <section id="operator-skills" data-operator-section="skills" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <div className={pageStyles.skillHeading}>
                  <h2>{text('section.skills')}</h2>
                  {priorityGuideGroups.length > 0 && (
                    <a className="ghost btn-sm" href="#mastery" aria-label={text('skills.priorityGuide')}>
                      <span><span className={pageStyles.masteryGuidePrefix}>{text('section.mastery')} </span>{text('skills.priorityGuideShort')}</span>
                    </a>
                  )}
                </div>
                <TranslationNote region={operator.sourceRegion} native={nativeSkill} credit={operator.translationCredits?.skills} text={[activeSkill?.name, activeSkill?.recoveryType, activeSkill?.activationType, activeStep?.description]} />
                {/* The site's tabs, each with the skill's icon: they were 56x62 icon
                    tiles in a column beside the title, a fourth tab look. */}
                <Tabs
                  label={text('skills.tabs')}
                  id="operator-skill"
                  className={`op-skill-tabs ${pageStyles.skillTabs}`}
                  value={activeSkillIndex}
                  onChange={pickSkill}
                  options={skillList.map((s, i) => {
                    const iconPath = s.icon || getSkillIconPath(operator.name, s.name);
                    const tab = text('skills.tab', { number: i + 1 });
                    const skillName = recordText.skillName(i, s.name) || tab;
                    const recommendations = showRecommendations
                      ? (s.recommendation ?? []).filter(hasMasteryPriority).map(({ mastery, order }) =>
                        [mastery?.toUpperCase(), order && masteryOrderLabel(order, lang)].filter(Boolean).join(' · '))
                      : [];
                    return {
                      value: i,
                      label: <span className={pageStyles.skillTabLabel}>
                        <span className={pageStyles.skillTabLong}>{tab}</span>
                        <span className={pageStyles.skillTabShort} aria-hidden="true">{text('skills.tabShort', { number: i + 1 })}</span>
                        {showRecommendations && <RecommendationBadge entries={s.recommendation} locale={lang} />}
                      </span>,
                      ariaLabel: [`${tab}: ${skillName}`, ...recommendations.filter(Boolean)].join(', '),
                      title: skillName,
                      icon: iconPath ? <Image src={iconPath} alt="" width={40} height={40} /> : undefined,
                    };
                  })}
                />

                {activeSkill && (
                  <div {...tabPanelProps('operator-skill', activeSkillIndex)}>
                    <h3 className={`entity-title entity-title-sm ${pageStyles.selectedSkill}`}>
                      {/* Overlapping variants reserve the tallest header at this width,
                          including wrapped names. */}
                      {skillList.map((skill, index) => (
                        <span key={index} className={pageStyles.skillTitleVariant}
                          aria-hidden={index !== activeSkillIndex} data-current={index === activeSkillIndex}
                          data-skill-title={skillTurn.from === null ? undefined : index === activeSkillIndex ? 'enter' : index === skillTurn.from ? 'exit' : undefined}
                          data-dir={skillTurn.from === null ? undefined : skillTurn.dir}>
                          <span>{recordText.skillName(index, skill.name) || text('skills.tab', { number: index + 1 })}</span>
                        </span>
                      ))}
                    </h3>


                    <div className={pageStyles.skillLevelControl}>
                      <label htmlFor="operator-skill-level">{text('skills.level')}</label>
                      <span className={pageStyles.skillLevelValue} aria-hidden="true">
                        {activeStep?.mastery != null && <OperatorGameIcon essential={`M${activeStep.mastery}`} label={text('skills.mastery', { mastery: activeStep.mastery })} size={24} color />}
                        <span>{activeStep?.mastery != null ? text('skills.mastery', { mastery: activeStep.mastery }) : text('skills.levelValue', { level: activeStep?.level ?? '—' })}</span>
                      </span>
                      <input id="operator-skill-level" type="range" min={0} max={Math.max(0, skillSteps.length - 1)} step={1}
                        value={activeStepIndex} aria-valuetext={activeStepLabel ?? undefined}
                        onChange={event => setActiveStepIndex(Number(event.target.value))} />
                    </div>

                    {activeStep && (
                      <div className="op-skill-step-detail" data-skill-turn={skillTurn.from === null ? undefined : skillTurn.rev % 2 ? 'a' : 'b'}>
                        <dl className={pageStyles.skillMetrics}>
                          <div className={/^auto\b/i.test(activeSkill.recoveryType || '') ? pageStyles.skillMetricAuto : /^(?:offensive|defensive)\b/i.test(activeSkill.recoveryType || '') ? pageStyles.skillMetricAmber : undefined}><dt>{text('skills.spRecovery')}</dt><dd>{(activeSkill.recoveryType === recovery ? recovery?.replace(/ Recovery$/i, '') : recovery) || '—'}</dd></div>
                          <div className={/^auto\b/i.test(activeSkill.activationType || '') ? pageStyles.skillMetricAuto : /^manual\b/i.test(activeSkill.activationType || '') ? pageStyles.skillMetricAmber : undefined}><dt>{text('skills.activation')}</dt><dd>{recordText.control(activeSkill.activationType) || '—'}</dd></div>
                          <div className={pageStyles.skillMetricSp}><dt>{text('skills.initialSp')}</dt><dd>{activeStep.initialSp ?? '—'}</dd></div>
                          <div className={pageStyles.skillMetricSp}><dt>{text('skills.spCost')}</dt><dd>{activeStep.spCost ?? '—'}</dd></div>
                          <div><dt>{text(`skills.timing.${skillTiming.label}`)}</dt><dd>{'seconds' in skillTiming.value ? text('skills.timing.seconds', { seconds: skillTiming.value.seconds }) : 'word' in skillTiming.value ? text(`skills.timing.${skillTiming.value.word}`) : skillTiming.value.shown}</dd></div>
                        </dl>
                        <p lang={draft && skillDescription === activeStep.description ? 'en' : recordText.lang ?? undefined}><CombatText text={skillDescription} /></p>
                        {skillRange && activeSkillRange && (
                          <RangeComparison
                            label={text('skills.rangeActive')}
                            before={skillRange.baseRange}
                            after={activeSkillRange}
                            afterLabel={activeStepLabel ? text('skills.rangeActiveAt', { level: activeStepLabel }) : text('skills.rangeActiveNow')}
                            note={skillRange.changesAt.length > 0 ? text('skills.changesAt', { levels: formatLevelList(skillRange.changesAt, (levels, last) => text('skills.levelList', { levels, last })) }) : undefined}
                          />
                        )}

                        {!temporary && (
                          <div className={pageStyles.costs}>
                            <label htmlFor="skill-cost-scope">{text('costs.label')}</label>
                            <StyledSelect id="skill-cost-scope" align="end" label={text('costs.skill')} className={pageStyles.costSelect}
                              value={showTotal ? 'total' : 'step'} onChange={value => setShowTotal(value === 'total')}
                              options={[{ value: 'step', label: text('costs.selectedUpgrade') }, { value: 'total', label: text('costs.allSkillLevels', { level: activeStepLabel ?? '' }) }]} />
                            <CostRow cost={costForStep()} order={materialOrder} />
                          </div>
                        )}


                        {(() => {
                          // The record's own techniques and the rules its text matches, each once.
                          const allTechs = activeSkill ? skillTechniques(operator, activeSkill) : [];
                          return (
                            allTechs.length > 0 && (
                              <TechniqueList
                                translate={recordText.translate}
                                section="skills"
                                techniques={allTechs}
                                techniqueUnitIcons={techniqueUnitIcons}
                                techniqueBranchOperators={techniqueBranchOperators}
                                techniqueGroupOperators={techniqueGroupOperators}
                                techniqueRelatedOperators={techniqueRelatedOperators}
                              />
                            )
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {sectionVisible('talents') && operator.talents && (
              <section id="operator-talents" data-operator-section="talents" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <OperatorTalents key={operator.name} temporary={!!temporary} talents={recordText.talents(operator.talents)}
                  note={<TranslationNote region={operator.sourceRegion} native={recordText.native.talents(operator.talents)} credit={operator.translationCredits?.talents} text={operator.talents} />}
                  elites={operator.stats?.phases.map(phase => phase.elite) ?? []}
                  renderDetails={(_, unlocked, index) => {
                    const talent = operator.talents![index];
                    if (operator.internalName === 'char_1039_thorn2' && talent.name === 'El Alcance de la Visión') return <LodestarTalentDemo unlocked={unlocked} />;
                    // The record's own techniques and the rules its text matches, each once.
                    const allTechs = talentTechniques(operator, talent);
                    return allTechs.length > 0 ? <TechniqueList translate={recordText.translate} summary={text('mechanics.talent')} section="talents" techniques={allTechs} techniqueUnitIcons={techniqueUnitIcons} techniqueBranchOperators={techniqueBranchOperators} techniqueGroupOperators={techniqueGroupOperators} techniqueRelatedOperators={techniqueRelatedOperators} /> : null;
                  }} />
              </section>
            )}

            {sectionVisible('community') && <section id="operator-community" data-operator-section="community" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
              <CommunityStats maxElite={operator.stats?.phases.length?Math.max(...operator.stats.phases.map(phase=>phase.elite)):(operator.rarity??0)<=2?0:operator.rarity===3?1:2} operator={operator.name} rarity={operator.rarity??0} skills={skillList.length} skillNames={skillList.map((skill, index) => recordText.skillName(index, skill.name))} skillIcons={skillList.map(skill => skill.icon || getSkillIconPath(operator.name, skill.name))} modules={modules.map((m,index)=>({index,label:m.badgeText||m.name?.split(':')[0]||text('modules.fallback', { number: index+1 })}))} />
            </section>}

            {priorityGuideGroups.length > 0 && (
              <section id="operator-mastery" data-operator-section="mastery" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <h2>{text('section.masteryPriorities')}</h2>
                <MasteryPriorityGrid groups={priorityGuideGroups} locale={lang} skillNames={skillList.map((skill, index) => recordText.skillName(index, skill.name))} guideText={guideText} onPickSkill={pickSkill} />
              </section>
            )}

            {/* ---- Modules ---- */}
            {sectionVisible('modules') && (
              <section id="operator-modules" data-operator-section="modules" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <h2>{text('section.modules')}</h2>
                <div className="op-module-list" role="group" aria-label={text('section.modules')}>
                  {modules.map((m, i) => {
                    const isActive = i === activeModuleIndex;
                    const shortName = m.name?.includes(':') ? m.name.split(':')[0].trim() : m.name;
                    return (
                      <button
                        type="button"
                        key={i}
                        className="filter-chip op-module-card"
                        aria-pressed={isActive}
                        onClick={() => selectModule(i)}
                      >
                        {shortName || m.type}
                      </button>
                    );
                  })}
                </div>

                {activeModule && (
                  <div className="op-module-detail">
                    <h3>{activeModule.name || activeModule.type}</h3>
                    <TranslationNote region={operator.sourceRegion} native={!!sourceModule && recordText.native.module(sourceModule)} credit={activeModule.translationCredit} text={[activeModule.name, activeModule.mission, activeModule.stages]} />
                    {activeModule.mission && (
                      <div className="op-module-mission">
                        <button type="button" className="ghost" aria-expanded={showMission} onClick={() => setShowMission((s) => !s)}>
                          {text('modules.unlock')}
                        </button>
                        {showMission &&
                          Object.values(activeModule.mission)
                            .filter((v): v is string => !!v)
                            .map((req, i) => (
                              <p key={i} className="hint">
                                • <span>{req}</span>
                              </p>
                            ))}
                      </div>
                    )}

                    {activeModule.stages.length > 0 && (
                      <>
                        <SegmentedControl label={text('modules.stage')} className="op-module-stage-buttons"
                          value={activeModuleStage} onChange={setActiveModuleStage}
                          options={activeModule.stages.map((_, i) => ({ value: i, label: i + 1, ariaLabel: text('modules.stageNumber', { stage: i + 1 }) }))} />

                        {activeStage && (
                          <div className="op-module-stage-detail">
                            <p>
                              <OperatorStatModifiers text={activeStage.attributesIncreased} />
                            </p>
                            {getModuleStageEffects(activeModule, activeModuleStage).map(effect => (
                              <p key={effect.label}>
                                <b>{moduleEffectLabel(effect.label)}:</b> <span><CombatText text={recordText.translate(effect.text)} /></span>
                              </p>
                            ))}
                            {baseModuleRange && activeModuleRange && (
                              <RangeComparison
                                label={moduleRangeLabel}
                                before={baseModuleRange}
                                after={activeModuleRange}
                                afterLabel={moduleRangeLabel}
                              />
                            )}
                            {activeStage.tileMechanics?.map(mechanic => {
                              if (mechanic.kind === 'redeployment') return <MeleeRedeploymentArea key="redeployment" range={mechanic.grid} />;
                              const label = text('modules.area', { mechanic: mechanic.name });
                              return <RangeComparison key={mechanic.name} label={label} after={mechanic.grid} afterLabel={label} />;
                            })}
                            <div className={pageStyles.costs}>
                              <label htmlFor="module-cost-scope">{text('costs.label')}</label>
                              <StyledSelect id="module-cost-scope" align="end" label={text('costs.module')} className={pageStyles.costSelect}
                                value={showModuleTotal ? 'total' : 'step'} onChange={value => setShowModuleTotal(value === 'total')}
                                options={[{ value: 'step', label: text('costs.selectedStage') }, { value: 'total', label: text('costs.allStages', { stage: activeModuleStage + 1 }) }]} />
                              <CostRow cost={costForModuleStage()} order={materialOrder} />
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </section>
            )}

            {sectionVisible('promotion') && (
              <section id="operator-promotion" data-operator-section="promotion" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <h2>{text('section.promotion')}</h2>
                {operator.promotion.map((tier, index) => (
                  <div key={index} className={pageStyles.promotionTier}>
                    <h3><OperatorGameIcon essential={tier.tier} label={tier.tier} size={36} /></h3>
                    {tier.prerequisite && <p><OperatorStatModifiers text={recordLines.prerequisite(tier.prerequisite)} /></p>}
                    {tier.upgrades.length > 0 && <ul>{tier.upgrades.map((upgrade, index) => <li key={index}>{recordLines.upgrade(upgrade)}</li>)}</ul>}
                    <CostRow cost={tier.cost} order={materialOrder} promotion />
                  </div>
                ))}
              </section>
            )}

            {/* ---- Potential ---- */}
            {sectionVisible('potential') && (
              <section id="operator-potential" data-operator-section="potential" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <h2>{text('section.potential')}</h2>
                <TranslationNote region={operator.sourceRegion} native={recordText.native.potentials(operator.potential.levels)} credit={operator.translationCredits?.potential} text={operator.potential} />
                {operator.potential.levels.map((p, i) => {
                  const iconPath = p.level >= 2 && p.level <= 6 ? getEssentialIconPath(`Potential ${p.level}`) : null;
                  return (
                    <p key={i} className="op-potential-row">
                      {iconPath ? (
                        <OperatorGameIcon essential={`Potential ${p.level}`} label={text('potential.level', { level: p.level })} size={36} color />
                      ) : (
                        <b>{text('potential.row', { level: p.level })}</b>
                      )}
                      <span><CombatText text={recordText.potential(i, p.benefit)} /></span>
                    </p>
                  );
                })}
              </section>
            )}

            {/* ---- Base Skills ---- */}
            {sectionVisible('baseSkills') && operator.baseSkills && (
              <section id="operator-baseSkills" data-operator-section="baseSkills" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <h2>{text('section.baseSkills')}</h2>
                <TranslationNote region={operator.sourceRegion} native={recordText.native.baseSkills(operator.baseSkills)} credit={operator.translationCredits?.baseSkills} text={operator.baseSkills} />
                <div className="op-base-skill-list">
                  {operator.baseSkills.map((bs, i) => {
                    const iconPath = getBaseSkillIconPath(operator.name, bs);
                    const shown = recordText.baseSkill(bs.buffId, { name: baseSkillDisplayName(bs), description: bs.description });
                    return (
                      <div key={i} className="op-base-skill-card">
                        <div className="op-base-skill-header">
                          {iconPath && <Image src={iconPath} alt="" width={32} height={32} />}
                          <div>
                            <b>{shown.name}</b>
                            <p className="hint op-base-skill-meta">
                              {facilityWord(bs.facility)}
                              {bs.eliteLevel && (
<OperatorGameIcon essential={bs.eliteLevel} label={bs.eliteLevel} size={24} />
                              )}
                            </p>
                          </div>
                        </div>
                        {shown.description === bs.description ? <p><BaseSkillText text={bs.description} keywords={bs.keywords} /></p>
                          : <p lang={recordText.lang ?? undefined}><CombatText text={shown.description} buffId={bs.buffId} /></p>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ---- Synergy ---- */}
            {sectionVisible('synergy') && (
              <section id="operator-synergy" data-operator-section="synergy" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <h2>{text('section.synergy')}</h2>
                {operator.synergies && (
                <div className="op-synergy-list">
                  {operator.synergies.map((entry, i) => {
                    const note = synergyNote(operator.internalName, entry.type, entry.description);
                    const description = note ? techniqueText.t(note) : recordText.translate(entry.description);
                    if (entry.type === 'category') {
                      return (
                        <div key={i} className="op-synergy-entry">
                          <div className="op-synergy-header">
                            <span className="op-synergy-value">{entry.values.join(', ')}</span>
                          </div>
                          {description && <p className="op-synergy-description">{note ? description : <CombatText text={description} />}</p>}
                          <p className="hint">{text('synergy.categoryPending')}</p>
                        </div>
                      );
                    }
                    const matches = synergyMatches[i] || [];
                    return (
                      <div key={i} className="op-synergy-entry">
                        <div className="op-synergy-header">
                          {entry.values.map((v, vi) => {
                            const iconPath = entry.type === 'branch' ? getBranchIconPath(v) : entry.type === 'faction' ? getFactionIconPath(v) : null;
                            const label = entry.type === 'unit' ? official.operatorName(v) : entry.type === 'branch' ? official.branchName(v) : v;
                            return (
                              <span key={vi} className="op-synergy-value">
                                {/* White art: a mask in the line's ink, or white on white in the light theme. */}
                                {iconPath && <OperatorGameIcon src={iconPath} label={entry.type === 'faction' ? official.factionName(v) : label} size={28} />}
                                {entry.type === 'faction' ? <FactionNames names={[v]} /> : <span>{label}</span>}
                              </span>
                            );
                          })}
                        </div>
                        {description && <p className="op-synergy-description">{note ? description : <CombatText text={description} />}</p>}
                        {matches.length > 0 && (
                          <div className="op-synergy-operators">
                            {matches.map((m) => (
                              <Link prefetch={false}
                                key={m.name}
                                href={operatorHref(m.name, 'synergy')}
                                className="op-synergy-operator"
                                aria-label={official.operatorName(m.name)}
                              >
                                <Image src={getOperatorIconPath(m as Operator)} alt={official.operatorName(m.name)} width={40} height={40} />
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                )}

                {/* Auto-detected faction/class synergies -- separate from the
                    manually-authored list above. Shows every operator whose
                    OWN faction/class matches one this operator belongs to,
                    where at least one operator's skill/talent genuinely
                    grants a buff to that faction/class. Contributors (with
                    their skill/talent badge) come first, then plain members,
                    capped at 10 total with no pagination. */}
                {autoSynergyGroups && autoSynergyGroups.length > 0 && (
                  <div className="op-synergy-list">
                    {autoSynergyGroups.map((group) => (
                      <div key={`${group.type}-${group.name}`} className="op-synergy-entry">
                        <div className="op-synergy-header">
                          <span className="op-synergy-value">
                            <span>
                              {group.type === 'faction' ? <FactionNames names={[group.name]} /> : classWord(group.name)} ({techniqueText.t(group.type === 'class' ? 'synergies.class' : 'synergies.faction')})
                            </span>
                          </span>
                        </div>
                        <div className="op-synergy-operators">
                          {group.entries.map(e => (
                            <SynergyPortrait key={e.operatorName} entry={e} book={synergyBook} fallback={synergyFallback} />
                          ))}
                        </div>
                        {group.entries.some((e) => e.isContributor) && (
                          <div className="op-synergy-source-list">
                            {group.entries.filter(e => e.isContributor).map(e => (
                              <SynergySources key={e.operatorName} entry={e} book={synergyBook} fallback={synergyFallback} operatorPage />
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ---- Character Info ---- */}
            {sectionVisible('characterInfo') && (
              <section id="operator-characterInfo" data-operator-section="characterInfo" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <h2>{text('section.profile')}</h2>
                  <div className={pageStyles.facts}>
                    <div className="op-sticky-meta op-sticky-meta-factions">
                      {operator.faction && (
                        <span>
                          <b>{text('profile.mainFaction')}</b> <FactionNames names={[operator.faction]} />
                        </span>
                      )}
                      {operator.umbrellaFactions && operator.umbrellaFactions.length > 0 && (
                        <span>
                          <b>{text('profile.umbrellaFaction')}</b> <FactionNames names={operator.umbrellaFactions} />
                        </span>
                      )}
                      {operator.connectedFactions && operator.connectedFactions.length > 0 && (
                        <span>
                          <b>{text('profile.connectedFaction')}</b> <FactionNames names={operator.connectedFactions} />
                        </span>
                      )}
                      {!operator.faction &&
                        (!operator.umbrellaFactions || operator.umbrellaFactions.length === 0) &&
                        (!operator.connectedFactions || operator.connectedFactions.length === 0) && (
                          <span>
                            <b>{text('profile.faction')}</b> —
                          </span>
                        )}
                    </div>
                    {tagRow}
                    <div className="op-sticky-meta">
                      {/* A trait that changes starts each promotion on its own line under "Trait:". */}
                      <span>
                        <b>{text('profile.trait')}</b> {traitLines[0]?.stage && <br />}
                        {traitLines.length ? <OperatorTraitLines lines={traitLines} highlight={false} /> : '—'}
                      </span>
                      <span>
                        <b>{text('profile.obtain')}</b> {recruitment ?? howToObtainDisplay ?? text('page.unknown')}
                        {releaseLabel && (
                          <span className="op-release-countdown"> ({releaseLabel})</span>
                        )}
                      </span>
                    </div>
                  </div>

                {/* Basic info and the physical exam in the reader's client's words where every row
                    paired (useOperatorStory); the record's English labels stay the keys. */}
                {([['record', operator.characterInfo && Object.entries(operator.characterInfo).map(([key, value]) => ({ key, label: key, value, lang: undefined }))],
                  ['basicInfo', operator.basicInfo && story.info('basicInfo', operator.basicInfo)],
                  ['physical', operator.physicalExam && story.info('physicalExam', operator.physicalExam)]] as const)
                  .map(([label, rows]) => rows && (
                    <div key={label} className="op-char-info-block">
                      <h3>{text(`profile.${label}`)}</h3>
                      {rows.map(row => (
                        <p key={row.key} lang={row.lang} className={row.key === 'Auto Recovery' ? 'op-char-info-highlight' : undefined}>
                          <b>{row.label}:</b> {row.value}
                        </p>
                      ))}
                    </div>
                  ))}
              </section>
            )}

            {operator.files?.length ? (
              <div id="operator-files" data-operator-section="files" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <OperatorFilesPanel key={`files-${operator.name}`} files={operator.files} story={story} unlock={recordLines.unlock} />
              </div>
            ) : null}

            {voiceData?.lines.length ? (
              <div id="operator-voiceLines" data-operator-section="voiceLines" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <OperatorVoiceLines key={`voices-${operator.internalName}`} data={voiceData} packRequest={voicePackRequest} story={story} />
              </div>
            ) : null}

            {sectionVisible('guides') && (
              <section id="operator-guides" data-operator-section="guides" tabIndex={-1} className={`op-section ${pageStyles.section}`}>
                <h2>{text('section.guides')}</h2>
                {operator.guides && operator.guides.length > 0 ? (
                  <div className="video-scroller">
                    {operator.guides.map((g: GuideEntry, i: number) => (
                      <GuideVideoCard key={g.videoId || i} guide={g} operatorName={operator.name} />
                    ))}
                  </div>
                ) : (
                  <p className="hint">{text('guides.none')}</p>
                )}
              </section>
            )}
            </div>
          </div>
          </div>
      </main>
      </div>

      {zooming && shownAppearance?.fullPath && (() => {
        const viewableIndices = appearances
          .map((item, idx) => (item.fullPath ? idx : -1))
          .filter((idx) => idx >= 0);
        const pos = viewableIndices.indexOf(shownIndex);
        const canCycle = pos >= 0 && viewableIndices.length > 1;
        const step = (delta: number) => {
          const nextIdx = viewableIndices[(pos + delta + viewableIndices.length) % viewableIndices.length];
          selectAppearance(nextIdx);
          setShownIndex(nextIdx);
          // Behind the zoom: the picture just changes.
          setArtTurn(null);
        };
        return (
          <SkinZoomOverlay
            voiceOperator={temporary ? undefined : operator.name}
            image={shownAppearance.fullPath}
            name={temporary?.name ?? shownAppearance.label}
            dynamic={dynamicArt[shownAppearance.label] ?? null}
            alternate={dynamicArt[`${shownAppearance.label}^sp_dyn`] ?? null}
            onPrev={canCycle ? () => step(-1) : undefined}
            onNext={canCycle ? () => step(1) : undefined}
            positionLabel={canCycle ? `${pos + 1} / ${viewableIndices.length}` : undefined}
            onClose={() => setZooming(false)}
          />
        );
      })()}
    </CombatKeywords>
  );
}

export const getStaticPaths: GetStaticPaths = async () => {
  const operators = getAllOperators();
  return {
    paths: [...operatorPageNames(operators), ...getTemporaryOperators().map(temporaryPageName)].map(name => ({ params: { name } })),
    fallback: 'blocking',
  };
};

interface OperatorRelationIndexes {
  branches: Map<string, RelatedOperator[]>;
  artists: Map<string, RelatedOperator[]>;
  voiceActors: Map<string, RelatedOperator[]>;
}

let operatorRelationIndexes: OperatorRelationIndexes | null = null;

function buildOperatorRelationIndexes(allOperators: Operator[], skins: ReturnType<typeof getAllSkins>): OperatorRelationIndexes {
  if (operatorRelationIndexes) return operatorRelationIndexes;
  const branches = new Map<string, RelatedOperator[]>();
  const artists = new Map<string, RelatedOperator[]>();
  const voiceActors = new Map<string, RelatedOperator[]>();

  const add = (index: Map<string, RelatedOperator[]>, key: string | null | undefined, candidate: Operator) => {
    if (!key) return;
    const rows = index.get(key) ?? [];
    if (!rows.some(row => row.name === candidate.name)) {
      rows.push({ name: candidate.name, rarity: candidate.rarity, ...portraitStatus(candidate) });
      index.set(key, rows);
    }
  };

  for (const candidate of allOperators) {
    add(branches, candidate.branch, candidate);
    const credits = getOperatorArtworkCredits(candidate, getOperatorAppearances(candidate), skins);
    const candidateArtists = new Set(Object.values(credits).flatMap(credit => [credit.illustrator, credit.originalDesigner]).filter((value): value is string => Boolean(value)));
    candidateArtists.forEach(artist => add(artists, artist, candidate));

    const voices = getOperatorVoiceData(candidate.internalName ?? candidate.name);
    const candidateActors = new Set((voices?.packs ?? []).filter(pack => pack.status === 'current').flatMap(pack => pack.actors).filter(Boolean));
    candidateActors.forEach(actor => add(voiceActors, actor, candidate));
  }

  for (const index of [branches, artists, voiceActors]) {
    for (const rows of index.values()) rows.sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0) || a.name.localeCompare(b.name));
  }

  operatorRelationIndexes = { branches, artists, voiceActors };
  return operatorRelationIndexes;
}

/** Older exported operator pages can still carry both filenames after an outfit rename. */
function withCanonicalAppearances(props: Props): Props {
  const appearances = canonicalOperatorAppearances(props.operator.name, props.appearances);
  if (appearances.length === props.appearances.length) return props;
  const removed = new Set(props.appearances.filter(appearance => !appearances.includes(appearance)).map(appearance => appearance.label));
  const keep = <T,>(values: Record<string, T>) =>
    Object.fromEntries(Object.entries(values).filter(([label]) => !removed.has(label)));
  return {
    ...props,
    appearances,
    artworkCredits: keep(props.artworkCredits),
    skinObtainByLabel: keep(props.skinObtainByLabel),
    ...(props.chibis && { chibis: keep(props.chibis) }),
    ...(props.dynamicArt && { dynamicArt: keep(props.dynamicArt) }),
  };
}

function otherForms(records: TemporaryOperator[], name: string) {
  const family = (label: string) => label.replace(/^Lord\//, '');
  const base = family(name);
  return records.filter(op => family(op.name) === base)
    .map(op => ({ page: temporaryPageName(op), label: op.name === base ? op.mode : op.name }));
}

function temporaryProps(recruit: TemporaryOperator, records: TemporaryOperator[], related: OperatorDirectory['related']): Props {
  const detail = temporaryDetail(recruit);
  const emblem = getFactionIconPath(detail.faction);
  const relatedForms = otherForms(records.filter(op => op !== recruit), recruit.name);
  if (related.some(op => op.name === recruit.name)) relatedForms.unshift({ page: recruit.name, label: recruit.name });
  const branchRelatedOperators = related.filter(op => op.branch === recruit.branch)
    .map(op => ({ name: op.name, rarity: op.rarity, ...portraitStatus(op) }))
    .sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0) || a.name.localeCompare(b.name));
  return {
    operator: detail, temporary: temporaryIdentity(recruit), relatedForms, appearances: temporaryOperatorAppearances(recruit),
    overviewRanges: getOperatorAttackRanges(detail, OPERATOR_DEPLOY.ranges),
    factionEmblem: emblem && publicFileExists(emblem) ? emblem : null,
    skillRanges: recruit.skillRanges ?? null, skillTimings: [], branchRelatedOperators,
    artworkCredits: {}, skinObtainByLabel: {}, relatedByArtist: {}, relatedByVoiceActor: {},
    forms: null, voiceData: null, synergyMatches: [], autoSynergyGroups: [], materialOrder: [],
    techniqueUnitIcons: {}, techniqueBranchOperators: {}, techniqueGroupOperators: {}, techniqueRelatedOperators: {},
  };
}

const readOperatorPage = withContentPage<Props>("/operators/[name]", async ({ params }) => {
  const name = params?.name as string;
  const operator = getOperatorByName(name);
  const records = getTemporaryOperators();
  if (!operator) {
    const recruit = records.find(op => temporaryPageName(op) === name);
    return recruit ? { props: temporaryProps(recruit, records, getAllOperators()) } : { notFound: true };
  }
  const relatedForms = otherForms(records, operator.name);
  const appearances = getOperatorAppearances(operator);
  const skins = getAllSkins();
  const artworkCredits = getOperatorArtworkCredits(operator, appearances, skins);

  // Maps each skin appearance's label to a short "how to obtain" price
  // string (e.g. "18 OP", "400 DC"), reusing the exact same
  // parsePrices/formatPrices helpers the skins gallery uses off each
  // skin's own howToObtain text. Skins with no parseable certificate/
  // Originite Prime price (Default, Elite 2, most Collab pieces, Welfare,
  // etc.) are simply left out of the map -- nothing renders for those.
  const skinObtainByLabel: Record<string, string> = {};
  for (const skin of skins) {
    if (skin.model !== operator.name) continue;
    const prices = parsePrices(skin.howToObtain);
    if (prices.length > 0) skinObtainByLabel[skin.name] = formatPrices(prices);
  }

  /* Related-operator cards carry no release state. They used to carry an isFuture judged at
     content export, which froze until the next release -- and nothing on the page read it:
     a card's icon comes from its name, rarity and portraitStatus. */
  const allOperators = getAllOperators();
  const voiceData = getOperatorVoiceData(operator.internalName ?? operator.name);
  const relationIndexes = buildOperatorRelationIndexes(allOperators, skins);
  const withoutCurrent = (rows: RelatedOperator[] | undefined) => (rows ?? []).filter(row => row.name !== operator.name);
  const branchRelatedOperators = operator.branch ? withoutCurrent(relationIndexes.branches.get(operator.branch)) : [];
  const relatedByArtist = Object.fromEntries(
    [...new Set(Object.values(artworkCredits).flatMap(credit => [credit.illustrator, credit.originalDesigner]).filter((value): value is string => Boolean(value)))]
      .map(artist => [artist, withoutCurrent(relationIndexes.artists.get(artist))]),
  );
  const relatedByVoiceActor = Object.fromEntries(
    [...new Set((voiceData?.packs ?? []).filter(pack => pack.status === 'current').flatMap(pack => pack.actors).filter(Boolean))]
      .map(actor => [actor, withoutCurrent(relationIndexes.voiceActors.get(actor))]),
  );
  const synergyMatches: SynergyMatchOperator[][] = (operator.synergies || []).map((entry) => {
    if (entry.type === 'category') return []; // category matching isn't defined yet
    const matches = allOperators.filter((op) => {
      if (op.name === operator.name) return false;
      if (entry.type === 'branch') return op.branch !== null && entry.values.includes(op.branch);
      if (entry.type === 'faction') return op.faction !== null && entry.values.includes(op.faction);
      if (entry.type === 'tag') return op.tags.some((t) => entry.values.includes(t));
      if (entry.type === 'unit') return entry.values.includes(op.name);
      return false;
    });
    matches.sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0));
    // "unit" is an explicit, named list -- show all of them, not a
    // truncated roster match like branch/faction/tag.
    const limit = entry.type === 'unit' ? entry.values.length : entry.type === 'faction' ? 10 : 5;
    return matches.slice(0, limit).map((op) => ({ name: op.name, rarity: op.rarity }));
  });

  // Auto-detected faction/class synergies -- scans EVERY operator's
  // skills/talents for a mention of THIS operator's own faction or
  // class specifically (not the full 41-faction + 8-class sweep the
  // Synergies page does), since this section only needs to answer
  // "does this operator benefit from something, and who provides it."
  // Still needs the FULL candidate list when scanning each text,
  // though -- otherwise substring suppression (e.g. "Ursus" wrongly
  // matching inside "Ursus Student Self-Governing Group") can't work,
  // since there'd be nothing to suppress against.
  const allFactionNames = new Set<string>();
  for (const op of allOperators) {
    if (op.faction) allFactionNames.add(op.faction);
    (op.umbrellaFactions || []).forEach((f) => allFactionNames.add(f));
    (op.connectedFactions || []).forEach((f) => allFactionNames.add(f));
  }
  const allCandidateNames: { name: string; type: 'faction' | 'class' }[] = [
    ...Array.from(allFactionNames).map((name) => ({ name, type: 'faction' as const })),
    ...SYNERGY_CLASS_NAMES.map((name) => ({ name, type: 'class' as const })),
  ];
  // Roster names that contain a faction/class name ("Vina Victoria"): the name
  // is the operator, not a mention of the faction.
  const ignoredNames = namesContainingSynergyTerms(allOperators.map((op) => op.name), allCandidateNames);
  const AUTO_SYNERGY_PAGE_SIZE = 10;
  const ownGroupTargets: { name: string; type: 'faction' | 'class' }[] = [];
  const seenOwnTargets = new Set<string>();
  function addOwnTarget(name: string | null | undefined, type: 'faction' | 'class') {
    if (!name || seenOwnTargets.has(`${type}-${name}`)) return;
    seenOwnTargets.add(`${type}-${name}`);
    ownGroupTargets.push({ name, type });
  }
  addOwnTarget(operator.faction, 'faction');
  (operator.umbrellaFactions || []).forEach((f) => addOwnTarget(f, 'faction'));
  (operator.connectedFactions || []).forEach((f) => addOwnTarget(f, 'faction'));
  addOwnTarget(operator.class, 'class');

  const autoSynergyGroups: AutoSynergyGroup[] = ownGroupTargets
    .map(({ name, type }) => {
      const groupKey = `${type}-${name}`;
      const opMap = new Map<string, AutoSynergyEntry & { rarity: number | null }>();

      for (const op of allOperators) {
        if (isSynergyExcluded(groupKey, op.name)) continue;
        const iconPath = getOperatorIconPath(op);
        const badges: AutoSynergyBadge[] = [];
        for (const skill of getSkillList(op)) {
          const highestLevelText = skill.levels.length > 0 ? skill.levels[skill.levels.length - 1].description : null;
          const found = highestLevelText ? findSynergyMatches(highestLevelText, allCandidateNames, { ignoredNames }).find((m) => m.name === name && m.type === type) : null;
          if (found) {
            badges.push({ label: skill.name || '', skillIconPath: skill.icon || getSkillIconPath(op.name, skill.name), talentLabel: null, sourceText: highestLevelText, matchedKeyword: found.matchedTerm });
          }
        }
        (op.talents || []).forEach((talent, ti) => {
          const lastRowText = talent.rows.length > 0 ? talent.rows[talent.rows.length - 1].description : null;
          const found = lastRowText ? findSynergyMatches(lastRowText, allCandidateNames, { ignoredNames }).find((m) => m.name === name && m.type === type) : null;
          if (found) {
            badges.push({ label: `T${ti + 1}`, skillIconPath: null, talentLabel: `T${ti + 1}`, sourceText: lastRowText, matchedKeyword: found.matchedTerm });
          }
        });
        if (badges.length > 0) {
          opMap.set(op.name, { operatorName: op.name, operatorIconPath: iconPath, isContributor: true, badges, rarity: op.rarity });
        }
      }

      if (opMap.size === 0) return null; // no genuine contributor found -- skip this group entirely, per "if there's a hit"

      for (const op of allOperators) {
        if (opMap.has(op.name)) continue;
        if (isSynergyExcluded(groupKey, op.name)) continue;
        // "Rhodes Island Recon" is itself an operator's name, whose
        // own faction field is literally "Rhodes Island" -- but they
        // aren't meant to be a synergy member of that faction.
        if (op.name === 'Rhodes Island Recon' && groupKey === 'faction-Rhodes Island') continue;
        const belongs = type === 'class' ? op.class === name : operatorBelongsToFaction(op, name);
        if (!belongs) continue;
        opMap.set(op.name, { operatorName: op.name, operatorIconPath: getOperatorIconPath(op), isContributor: false, badges: [], rarity: op.rarity });
      }

      const entries = Array.from(opMap.values())
        .sort((a, b) => {
          if (a.isContributor !== b.isContributor) return a.isContributor ? -1 : 1;
          return (b.rarity ?? 0) - (a.rarity ?? 0);
        })
        .slice(0, AUTO_SYNERGY_PAGE_SIZE) // hard cap, no pagination for this section
        .map(({ operatorName, operatorIconPath, isContributor, badges }) => ({ operatorName, operatorIconPath, isContributor, badges }));

      return { name, type, entries };
    })
    .filter((g): g is AutoSynergyGroup => g !== null);

  const techniqueUnitIcons: Record<string, SearchableOperator> = {};
  const techniqueBranchOperators: Record<string, SearchableOperator[]> = {};
  const techniqueGroupOperators: Record<string, SearchableOperator[]> = {};
  const allTechniqueLists: SkillTechnique[][] = [
    ...getSkillList(operator).map((s) => skillTechniques(operator, s)),
    ...(operator.talents || []).map((t) => talentTechniques(operator, t)),
  ];
  for (const techniques of allTechniqueLists) {
    for (const tech of techniques) {
      if (tech.unit && !techniqueUnitIcons[tech.unit]) {
        const match = allOperators.find((op) => op.name === tech.unit);
        if (match) techniqueUnitIcons[tech.unit] = { name: match.name, rarity: match.rarity, ...portraitStatus(match) };
      }
      if (tech.branch && !techniqueBranchOperators[tech.branch]) {
        const matches = allOperators.filter((op) => op.name !== operator.name && op.branch === tech.branch);
        matches.sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0));
        techniqueBranchOperators[tech.branch] = matches.slice(0, 5).map((op) => ({ name: op.name, rarity: op.rarity, ...portraitStatus(op) }));
      }
      if (tech.group && tech.members && !techniqueGroupOperators[tech.group]) {
        techniqueGroupOperators[tech.group] = tech.members
          .map((name) => allOperators.find((op) => op.name === name))
          .filter((op): op is (typeof allOperators)[number] => !!op)
          .map((op) => ({ name: op.name, rarity: op.rarity, ...portraitStatus(op) }));
      }
    }
  }

  // Which OTHER operators share each of this operator's own techniques
  // -- reuses the same site-wide grouping the standalone Techniques
  // page builds (buildTechniqueGroups is memoized, so this doesn't
  // re-run the expensive full-roster scan per operator page). Only
  // meaningful for "plain" techniques (no unit/branch/group reference
  // of their own already shown inline) -- those already display
  // relevant operators directly, so this would be redundant for them.
  const allGroupsByName = new Map(buildTechniqueGroups().map((g) => [g.name, g]));
  const techniqueRelatedOperators: Record<string, { entries: SearchableOperator[]; totalCount: number }> = {};
  for (const techniques of allTechniqueLists) {
    for (const tech of techniques) {
      if (tech.unit || tech.branch || tech.group) continue; // already covered inline above
      if (!tech.name) continue; // nothing to look up or key by without a name
      if (techniqueRelatedOperators[tech.name]) continue;
      const group = allGroupsByName.get(tech.name);
      if (!group) continue;
      const others = group.entries.filter((e) => e.operatorName !== operator.name);
      if (others.length === 0) continue;
      const entries: SearchableOperator[] = others.slice(0, 4).map((e) => {
        const match = allOperators.find((op) => op.name === e.operatorName);
        return { name: e.operatorName, rarity: e.rarity, ...(match ? portraitStatus(match) : {}) };
      });
      techniqueRelatedOperators[tech.name] = { entries, totalCount: others.length };
    }
  }

  /* The forms of this operator, if it has any. data/operator-forms.json is keyed by every
     form's name, so the Guard page finds the same list the Caster page does. Cast through
     unknown because a JSON import gives the index signature a literal type. */
  const formsIndex = OPERATOR_FORMS as unknown as Record<string, { forms: OperatorForm[]; default: string }>;
  const forms = formsIndex[operator.name]?.forms ?? null;

  /* Only this operator's entry. The file holds 174 operators and shipping all of it to
     every page would be 73 kB for the sake of one operator's three skills. */
  /* Through unknown, because a JSON import widens [1, 2] to number[] and CroppedRange
     wants the pair. The shape is guaranteed by the script that writes the file, which
     fails the build rather than emitting a grid it could not decode. */
  const allSkillRanges = SKILL_RANGES as unknown as Record<string, Record<string, SkillRangeChange>>;
  const skillRanges = allSkillRanges[operator.name] ?? null;
  // Resolve on the server: only this operator's compact grids reach the page.
  const overviewRanges = getOperatorAttackRanges(operator, OPERATOR_DEPLOY.ranges);

  const skillTimingTable = process.env.ARKPEDIA_WORKER === '1' ? readDataTable<{ operators: Record<string, (SkillTiming | null)[][]> }>('skill-timings.json') : (await import('@/data/skill-timings.json')).default as unknown as { operators: Record<string, (SkillTiming | null)[][]> };
  const skillTimings = skillTimingTable.operators[operator.internalName ?? ''] ?? [];
  const factionPath = getFactionIconPath(operator.faction);
  const factionEmblem = factionPath && publicFileExists(factionPath) ? factionPath : null;
  // The cost rows sort by the release's catalogue, not by a list compiled into the page.
  const materialOrder = materialOrderFor(await loadMaterialCatalogue(), plannerCostNames(operator));
  // Only the pointer of each artwork that has an animated version: the model loads in the browser, when asked for.
  const dynamicArt = operatorDynamicArt(await loadDynamicArtIndex(), operator, appearances, skins);
  const { operatorEP } = await import('@/lib/operators/operatorEP');
  const summonTable = process.env.ARKPEDIA_WORKER === '1' ? readDataTable<Record<string, Summon[]>>('operator-summons.json') : (await import('@/data/operator-summons.json')).default as unknown as Record<string, Summon[]>;
  const chibiIndex = process.env.ARKPEDIA_WORKER === '1' ? readDataTable<Record<string, ChibiFacings>>('chibi-art.json') : (await import('@/data/chibi-art.json')).default as unknown as Record<string, ChibiFacings>;
  const chibis = Object.fromEntries(appearances.flatMap(appearance => { const id = appearanceSkinId(operator, appearance, skins); return id && chibiIndex[id] ? [[appearance.label, chibiIndex[id]]] : []; }));
  return { props: { sharedBannerWindows: true, ...(relatedForms.length && { relatedForms }), chibis, summons: summonTable[operator.internalName ?? ''] ?? [], epTrack: operatorEP(operator), artworkCredits, factionEmblem, skillTimings, operator, appearances, skinObtainByLabel, synergyMatches, autoSynergyGroups, techniqueUnitIcons, techniqueBranchOperators, techniqueGroupOperators, techniqueRelatedOperators, forms, skillRanges, overviewRanges, voiceData, branchRelatedOperators, relatedByArtist, relatedByVoiceActor, materialOrder, dynamicArt } };
}, {
  // A release exported before cost rows carried their order: this deployment's catalogue fills it in.
  // And one exported before animated art: this deployment's data/dynamic-art.json fills the pointers in.
  finalize: async (props) => props.temporary
    ? Promise.resolve({ ...props, appearances: props.appearances.filter(appearance => appearance.label === 'Base') })
    : completeOperatorText(withCanonicalAppearances(await withReleasedDebut(props))).then(props => withMaterialOrder(props, (page) => plannerCostNames(page.operator))).then(withOperatorDynamicArt).then(page => completeOperatorExtras(page, {
    chibis: async () => {
      const chibiIndex = process.env.ARKPEDIA_WORKER === '1' ? readDataTable<Record<string, ChibiFacings>>('chibi-art.json') : (await import('@/data/chibi-art.json')).default as unknown as Record<string, ChibiFacings>;
      const skins = (await import('@/data/skins.json')).default as import('@/lib/skins/skinTypes').Skin[];
      return Object.fromEntries(page.appearances.flatMap(appearance => { const id = appearanceSkinId(page.operator, appearance, skins); return id && chibiIndex[id] ? [[appearance.label, chibiIndex[id]]] : []; }));
    },
    summons: async () => {
      const summonTable = process.env.ARKPEDIA_WORKER === '1' ? readDataTable<Record<string, Summon[]>>('operator-summons.json') : (await import('@/data/operator-summons.json')).default as unknown as Record<string, Summon[]>;
      return summonTable[page.operator.internalName ?? ''] ?? [];
    },
    epTrack: async () => {
      const { operatorEP } = await import('@/lib/operators/operatorEP');
      return operatorEP(page.operator);
    },
  })).then(withOperatorGuides),
});

// Previous compilers know only the collectible routes. Use the same deploy's
// directory as the roster until a release publishes its own temporary forms.
// Preserve 404s for other names and for forms a newer release has removed.
export const getStaticProps: GetStaticProps<Props> = async context => {
  const result = await readOperatorPage(context);
  if (!('notFound' in result) || process.env.ARKPEDIA_EXPORT_CONTENT === '1') return result;
  const { records, related } = await shippedOperatorDirectory();
  const recruit = records.find(op => temporaryPageName(op) === context.params?.name);
  if (!recruit) return result;
  const roster = await readPublishedContentPageProps<{ temporaryOperators?: unknown }>('/operators');
  if (!roster || roster.temporaryOperators !== undefined) return result;
  return { props: await withSiteTables(temporaryProps(recruit, records, related)), revalidate: 900 };
};
