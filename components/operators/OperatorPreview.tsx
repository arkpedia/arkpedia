import { useClassWord } from './classStrings';
import TranslationNote from './TranslationNote';
import CombatText, { CombatKeywords } from './CombatText';
import Link from 'next/link';
import BaseSkillText from '@/components/operators/BaseSkillText';
import { ContentImg } from '@/components/content/ContentImage';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buildGachaOperatorPreview, type GachaOperatorPreview, type OperatorPreviewSource } from '@/lib/gacha/operatorPreviewData';
import type { SupportUnit } from '@/lib/account/accountStore';
import type { Owned } from '@/lib/planner/roster';
import type { PulledItem } from '@/lib/gacha/gachaTypes';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import SegmentedControl from '@/components/ui/SegmentedControl';
import XButton from '@/components/ui/XButton';
import { operatorHref } from '@/lib/operators/operatorHref';
import SkillRank from './SkillRank';
import PreviewArtwork from './PreviewArtwork';
import { StatReadout } from './OperatorStatsPanel';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';
import { useAppearanceName } from './useAppearanceName';
import { useOperatorDraft } from '@/lib/i18n/useOperatorDraft';
import { moduleEffectKind, useOperatorRecordText } from '@/lib/i18n/useOperatorRecordText';
import type { ModuleEffectKind } from '@/lib/i18n/officialRecordText';
import { useFacilityWord } from '@/components/base/facilityStrings';

export type OperatorPreviewItem = Pick<PulledItem, 'name' | 'icon'> & { rarity: number; build?: Owned; rosterContext?: boolean; support?: SupportUnit; initialSkill?: number };

/* A tab panel that keeps the tallest height it has had for this operator (the Anti-Page
   Jump rule's floor, reset per logical page): the preview scrolls inside itself, and a
   shorter panel clamped that scroll and moved the tabs under the reader's pointer (a module
   or stage 136px, Lin's S1 after the longer S3 45px). Every tab strip in the preview takes
   it. `hold` runs in the handler, before the switch. */
function usePanelFloor(page: string) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [floor, setFloor] = useState<{ page: string; px: number } | null>(null);
  const hold = () => {
    const el = ref.current;
    if (!el) return;
    const px = Math.ceil(el.getBoundingClientRect().height);
    setFloor((current) => ({ page, px: Math.max(current && current.page === page ? current.px : 0, px) }));
  };
  return { ref, hold, style: floor && floor.page === page ? { minHeight: floor.px } : undefined };
}

export function OperatorPreview({ item, onClose, navigation }: { item: OperatorPreviewItem; onClose: () => void; nativeModal?: boolean; navigation?: ReactNode }) {
  const modal = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [details, setDetails] = useState<GachaOperatorPreview | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [selectedSkill, setSelectedSkill] = useState(0);
  const [selectedModule, setSelectedModule] = useState(0);
  const [selectedStage, setSelectedStage] = useState(0);
  const officialNames = useOfficialRecordNames();
  const classWord = useClassWord();
  const text = useSiteText(OPERATOR_TEXT);
  const facilityWord = useFacilityWord();
  const draft = useOperatorDraft(details?.id);
  const recordText = useOperatorRecordText(details?.id, draft);
  const appearanceName = useAppearanceName();
  const effectLabel = (effect: { kind: ModuleEffectKind; name?: string }) => text(`modules.effect.${effect.kind}`, { name: effect.name ?? '' });
  /* One module stage's label and lines: the client's where its stage paired, else the record's,
     with the English label's words still put in the reader's language. */
  const stageText = (moduleId: string | undefined, index: number, english: { label: string | null; effect: string | null }) => {
    const own = recordText.moduleStage(moduleId, index);
    if (own) return { label: own.effects.map(effectLabel).join(' · '), effect: own.effects.map(effect => effect.text).join('\n') };
    const labels = english.label?.split(' · ');
    const lines = english.effect?.split('\n');
    const effect = labels && labels.length > 1 && lines?.length === labels.length
      ? lines.map(recordText.translate).join('\n') : recordText.translate(english.effect);
    const label = labels?.map(value => {
      const kind = moduleEffectKind(value);
      return kind ? effectLabel({ ...kind, name: recordText.translate(kind.name) }) : value;
    }).join(' · ') ?? null;
    return { label, effect };
  };
  // Display only: the fetch, the art path and the link keep the English name.
  const shownName = officialNames.operatorName(item.name);
  const shownBranch = details?.branch ? officialNames.branchName(details.branch) : null;
  const skillPanel = usePanelFloor(item.name);
  const modulePanel = usePanelFloor(item.name);
  useEffect(() => {
    const element = modal.current;
    const ownerDocument = element?.ownerDocument ?? document;
    const previousFocus = ownerDocument.activeElement as HTMLElement | null;
    const parentDialog = previousFocus?.closest('dialog');
    const parentScrollTop = parentDialog?.scrollTop;
    const previousOverflow = ownerDocument.body.style.overflow;
    if (!parentDialog) ownerDocument.body.style.overflow = 'hidden';
    if (element && !element.open) element.showModal();
    closeButton.current?.focus();
    return () => {
      if (element?.open) element.close();
      if (!parentDialog) ownerDocument.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
      // Closing a native dialog can scroll its opener before preventScroll focus runs.
      if (parentDialog && parentScrollTop !== undefined) parentDialog.scrollTop = parentScrollTop;
    };
  }, [onClose]);
  useEffect(() => {
    const controller = new AbortController();
    setDetails(null);
    setLoadError(false);
    setSelectedSkill(item.initialSkill??0);
    fetch(`/api/gacha-operator/${encodeURIComponent(item.name)}${item.build ? '?progression=1' : ''}`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error('Operator details unavailable'); return response.json() as Promise<GachaOperatorPreview | OperatorPreviewSource>; })
      .then((data) => {
        const operator = item.build ? buildGachaOperatorPreview(data as OperatorPreviewSource, item.build) : data as GachaOperatorPreview;
        setDetails(operator);
        const moduleIndex = operator.modules.findIndex((module) => module.type === 'Upgrade');
        const nextModule = moduleIndex < 0 ? 0 : moduleIndex;
        setSelectedModule(nextModule);
        setSelectedStage(Math.max(0, (operator.modules[nextModule]?.stages.length ?? 1) - 1));
      })
      .catch((error: unknown) => { if (!(error instanceof Error && error.name === 'AbortError')) setLoadError(true); });
    return () => controller.abort();
  }, [item.name, item.build, item.initialSkill]);
  const artFolder = ({1:'one',2:'two',3:'three',4:'four',5:'five',6:'six'} as Record<number, string>)[item.rarity] ?? 'six';
  const art = `/${artFolder}-star-skins/${encodeURIComponent(`${item.name} - Base.webp`)}`;
  const selectedModuleData = details?.modules[selectedModule];
  const moduleStage = selectedModuleData?.stages[selectedStage];
  const skill = details?.skills[selectedSkill];
  const shownStage = moduleStage ? stageText(selectedModuleData?.moduleId, selectedStage, moduleStage) : null;
  const content = (
      <div className="modal-box gacha-pull-preview" onClick={(event) => event.stopPropagation()}>
        <div className="gacha-pull-preview-header" data-navigation={navigation ? '' : undefined}>
          <div><span className="gacha-pull-preview-rarity"><Rarity n={rarityLevel(item.rarity)} /> {text('preview.operator')}{details?.className ? ` · ${classWord(details.className)}` : ''}{shownBranch ? ` / ${shownBranch}` : ''}</span><h2 id="gacha-pull-preview-title" lang={officialNames.operator(item.name) ? officialNames.lang : undefined}>{shownName}</h2></div>
          {navigation}
          <XButton ref={closeButton} className="gacha-preview-close" onClick={onClose} label={text('preview.close')} />
        </div>
        <div className="gacha-preview-body">
          <div className="gacha-preview-portrait">
            <PreviewArtwork src={art} alt={text('preview.artwork', { operator: shownName })} />
            <Link className="gacha-preview-link" href={operatorHref(item.name, null)}>{text('preview.viewPage')}</Link>
          </div>
          <div className="gacha-preview-data" role="region" aria-label={text('preview.details', { operator: shownName })} tabIndex={0}>
            {item.support&&<section className="gacha-preview-section" aria-label={text('preview.support')}>
              <h3>{text('preview.supportTitle')}</h3>
              <p>{[text('preview.supportLevel', { elite: item.support.elite, level: item.support.level }), item.support.potential ? text('potential.level', { level: item.support.potential }) : null].filter(Boolean).join(' · ')}</p>
              <p>{[
                item.support.skill ? text('preview.skill', { number: item.support.skill }) : text('preview.skillUnknown'),
                item.support.skillMastery == null ? text('preview.masteryUnknown') : text('skills.mastery', { mastery: item.support.skillMastery }),
                !item.support.module ? text('preview.noModule') : item.support.moduleLevel == null ? text('preview.moduleLevelUnknown') : text('preview.moduleLevel', { level: item.support.moduleLevel }),
              ].join(' · ')}</p>
              {!item.build&&<p className="hint">{text('preview.reference')}</p>}
            </section>}
            {item.rosterContext && !item.build && <p className="hint">{text('preview.notRecorded')}</p>}
            {!details && !loadError && <p className="gacha-preview-loading" role="status">{text('preview.loading')}</p>}
            {loadError && <p className="gacha-preview-loading" role="status">{text('preview.unavailable')}</p>}
            {details?.stats && <section className="gacha-preview-section">
              <h3>{text('section.stats')} <span>{text(item.build ? 'preview.statsLevelEstimate' : 'preview.statsLevel', { elite: details.stats.elite, level: details.stats.level })}</span></h3>
              <StatReadout
                primary={(['hp', 'atk', 'def', 'res'] as const).map(key => {
                  const trust = key === 'res' ? 0 : details.stats!.trust[key];
                  return { key, base: details.stats!.values[key], trust, total: details.stats!.values[key] + trust };
                })}
                secondary={[
                  { key: 'dp', value: details.stats.values.dp },
                  { key: 'block', value: details.stats.values.block },
                  { key: 'interval', value: details.stats.values.interval, seconds: true },
                  { key: 'redeploy', value: details.stats.values.redeploy, seconds: true },
                ]}
              />
            </section>}
            {/* A trait that changes is one entry per promotion, its stage where a talent's is.
                `?.` on the list: a response cached from before it existed has none. */}
            {!!details?.traitPhases?.length && <section className="gacha-preview-section">
              <h3>{text('preview.trait')}</h3>
              <TranslationNote region={details.sourceRegion} native={details.traitPhases.every(line => recordText.native.traitPhase(line.stage))} credit={details.translationCredits?.trait} text={details.traitPhases} />
              {details.traitPhases.map((line) => line.stage
                ? <div className="gacha-preview-entry" key={line.stage}>
                  <div className="gacha-preview-entry-title"><span>{appearanceName(line.stage, details.name)}</span></div>
                  <p><CombatText text={recordText.traitPhase(line.stage, line.text)} /></p>
                </div>
                : <p key="trait"><CombatText text={recordText.traitPhase(null, line.text)} /></p>)}
            </section>}
            {!!details?.talents.length && <section className="gacha-preview-section">
              <h3>{text('section.talents')}</h3>
              <TranslationNote region={details.sourceRegion} native={details.talents.every(talent => recordText.native.talentRow(talent.at))} credit={details.translationCredits?.talents} text={details.talents} />
              {details.talents.map((talent, index) => <div className="gacha-preview-entry" key={`${talent.name}-${index}`}>
                <div className="gacha-preview-entry-title"><strong>{talent.at ? recordText.talentName(talent.at[0], talent.name) : talent.name}</strong>{talent.stage && <span>{appearanceName(talent.stage, details.name)}</span>}</div>
                <p><CombatText text={talent.at ? recordText.talentRow(talent.at[0], talent.at[1], talent.description) : talent.description} /></p>
              </div>)}
            </section>}
            {!!details?.skills.length && <section className="gacha-preview-section gacha-preview-ability-section">
              <h3>{text('section.skills')}</h3>
              <TranslationNote region={details.sourceRegion} native={!!skill?.at && recordText.native.skill(skill.at[0], skill.at[1], skill.recovery, skill.activation)} credit={details.translationCredits?.skills} text={skill} />
              <Tabs label={text('skills.tabs')} id="gacha-preview-skill" className="gacha-preview-tabs" value={selectedSkill} onChange={(index) => { skillPanel.hold(); setSelectedSkill(index); }}
                options={details.skills.map((entry, index) => ({
                  value: index,
                  label: text('skills.tabShort', { number: index + 1 }),
                  // The name starts with what the tab shows (WCAG 2.5.3): "click S1" in
                  // voice control finds it.
                  ariaLabel: `${text('skills.tabShort', { number: index + 1 })}${entry.name ? `: ${recordText.skillName(index, entry.name)}` : ''}`,
                  title: recordText.skillName(index, entry.name) || undefined,
                  icon: entry.icon ? <ContentImg src={entry.icon} alt="" width={28} height={28} /> : undefined,
                }))} />
              {skill && <div ref={skillPanel.ref} className="gacha-preview-entry" {...tabPanelProps('gacha-preview-skill', selectedSkill)} style={skillPanel.style}>
                <div className="gacha-preview-entry-title"><strong>{recordText.skillName(selectedSkill, skill.name)}</strong><SkillRank rank={skill.rank} /></div>
                <div className="gacha-preview-skill-facts">
                  {skill.recovery && <span className={`gacha-preview-skill-fact${/^auto/i.test(skill.recovery) ? ' auto' : /^(?:offensive|defensive)/i.test(skill.recovery) ? ' amber' : ''}`}>{recordText.control(skill.recovery)}</span>}
                  {skill.activation && <span className={`gacha-preview-skill-fact${/^auto/i.test(skill.activation) ? ' auto' : /^manual/i.test(skill.activation) ? ' amber' : ''}`}>{recordText.control(skill.activation)}</span>}
                  {skill.spCost !== null && <span className="gacha-preview-skill-fact sp">{text('preview.sp', { initial: skill.initialSp ?? 0, cost: skill.spCost })}</span>}
                  {skill.duration !== null && <span className="gacha-preview-skill-fact">{typeof skill.duration === 'number' || /^\d+(?:\.\d+)?$/.test(String(skill.duration)) ? text('preview.seconds', { value: skill.duration }) : skill.duration}</span>}
                </div>
                <p><CombatText text={(skill.at ? recordText.skillLevel(skill.at[0], skill.at[1], skill.description) : skill.description) || text('preview.noDescription')} /></p>
              </div>}
            </section>}
            {!!details?.modules.length && <section className="gacha-preview-section gacha-preview-ability-section">
              <h3>{text('section.modules')}</h3>
              <Tabs label={text('statsPanel.module')} id="gacha-preview-module" className="gacha-preview-tabs gacha-preview-module-tabs" value={selectedModule}
                onChange={(index) => { modulePanel.hold(); setSelectedModule(index); setSelectedStage(Math.max(0, (details.modules[index]?.stages.length ?? 1) - 1)); }}
                options={details.modules.map((entry, index) => ({ value: index, label: recordText.moduleName(entry.moduleId, entry.name) }))} />
              <div ref={modulePanel.ref} {...tabPanelProps('gacha-preview-module', selectedModule)} style={modulePanel.style}>
                <TranslationNote region={details.sourceRegion} native={recordText.native.moduleStage(selectedModuleData?.moduleId, selectedStage)} credit={selectedModuleData?.translationCredit} text={[selectedModuleData?.name, moduleStage]} />
                {/* The stage as shown: the client's lines where they paired. */}
                {/* The module's stage is a value picked from 1-3, not a panel of its own:
                    the operator page's module stage is the same SegmentedControl. */}
                {selectedModuleData?.stages.length ? <>
                  <SegmentedControl label={text('modules.stage')} className="gacha-preview-stages" value={selectedStage} onChange={(stage) => { modulePanel.hold(); setSelectedStage(stage); }}
                    options={selectedModuleData.stages.map((entry, index) => ({ value: index, label: entry.stage }))} />
                  {moduleStage && <div className="gacha-preview-entry">
                    {moduleStage.attributes && <div className="gacha-preview-meta">{moduleStage.attributes}</div>}
                    {shownStage?.label && <strong>{shownStage.label}</strong>}
                    {shownStage?.effect && <p><CombatText text={shownStage.effect} /></p>}
                  </div>}
                </> : <p>{text('preview.noUpgrades')}</p>}
              </div>
            </section>}
            {!!details?.baseSkills?.length && <section className="gacha-preview-section gacha-preview-ability-section">
              <h3>{text('section.baseSkills')}</h3>
              <TranslationNote region={details.sourceRegion} native={recordText.native.baseSkills(details.baseSkills)} credit={details.translationCredits?.baseSkills} text={details.baseSkills} />
              <div className="gacha-preview-base-skills">
                {details.baseSkills.map((baseSkill, index) => <div className="gacha-preview-base-skill" key={`${baseSkill.name}-${index}`}>
                  {baseSkill.icon && <ContentImg src={baseSkill.icon} alt="" width={36} height={36} />}
                  <div>
                    <strong>{recordText.baseSkill(baseSkill.buffId, baseSkill).name}</strong>
                    {(baseSkill.facility || baseSkill.unlock) && <div className="gacha-preview-meta">{[facilityWord(baseSkill.facility), baseSkill.unlock].filter(Boolean).join(' · ')}</div>}
                    {recordText.baseSkill(baseSkill.buffId, baseSkill).description === baseSkill.description ? <p><BaseSkillText text={baseSkill.description} keywords={baseSkill.keywords} /></p>
                      : <p lang={recordText.lang ?? undefined}><CombatText text={recordText.baseSkill(baseSkill.buffId, baseSkill).description} buffId={baseSkill.buffId} /></p>}
                  </div>
                </div>)}
              </div>
            </section>}
          </div>
        </div>
      </div>
  );
  // Always render as a native top-layer <dialog> so previews stack cleanly above parent modals.
  return <CombatKeywords keywords={details?.combatKeywords} marks={recordText.marks}><dialog ref={modal} className="operator-preview-dialog" aria-labelledby="gacha-pull-preview-title"
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }} onClick={onClose}>
    {content}
  </dialog></CombatKeywords>;
}
