import Link from 'next/link';
import { useMemo, useState } from 'react';
import RecordDialog from '@/components/ui/RecordDialog';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { operatorHref } from '@/lib/operators/operatorHref';
import type { SynergyGroup } from '@/lib/techniques/buildSynergyGroups';
import { synergyBuffs } from '@/lib/techniques/synergyBuffs';
import { OperatorFace } from './OperatorFaces';
import SourceTag from './SourceTag';
import { markSynergyKeyword } from './MatchText';
import SynergyEmblem from './SynergyEmblem';
import { useTechniqueText } from './useTechniqueText';
import CombatText, { CombatKeywords } from '@/components/operators/CombatText';
import { recordTextLookups } from '@/lib/i18n/useOperatorRecordText';
import { draftWord } from '@/lib/i18n/operatorDraft';
import { useOperatorDraft } from '@/lib/i18n/useOperatorDraft';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

const MEMBERS = 30;

/**
 * One faction's or class's record over /synergies: who grants it what, in their own words,
 * and the operators it reaches. A dialog, so opening and closing it never changes the
 * page's height (the Anti-Page Jump rule); the member list grows as it is read.
 */
export default function SynergyRecord({ group, emblem, onClose }: { group: SynergyGroup; emblem: string | null; onClose: () => void }) {
  const words = useTechniqueText();
  const draft = useOperatorDraft('synergies');
  const { marks } = useMemo(() => recordTextLookups(null, draft), [draft]);
  const official = useOfficialRecordNames();
  const faction = group.type === 'faction' ? official.faction(group.name) : null;
  const name = faction ?? group.name;
  const { t } = words;
  const [members, setMembers] = useState(MEMBERS);
  const givers = group.entries.filter((e) => e.isContributor);
  const others = group.entries.filter((e) => !e.isContributor);
  const kind = t(group.type === 'class' ? 'synergies.class' : 'synergies.faction');

  return (
    <RecordDialog label={t('synergy.label', { name })} onClose={onClose} className="technique-record">
      <div className="synergy-record-head">
        <SynergyEmblem group={group} emblem={emblem} size={48} />
        <div>
          <p className="technique-record-eyebrow">{kind}</p>
          <h2 className="entity-title technique-record-title" lang={faction ? official.lang : undefined}>{name}</h2>
        </div>
      </div>
      <p className="technique-record-definition">
        {t(group.type === 'class' ? 'synergy.giversClass' : 'synergy.giversFaction', { count: givers.length, name })}
        {others.length > 0 ? t('synergy.reach', { count: others.length, name }) : t('synergy.end')}
      </p>

      <h3 className="technique-record-section">{t('synergy.grantedBy')}</h3>
      <ul className="technique-rows">
        {givers.map((e) => (
          <li key={e.operatorName} className="technique-row">
            <Link prefetch={false} href={operatorHref(e.operatorName, null)} className="technique-row-op">
              <OperatorFace face={e} size={48} />
              <span className="technique-row-who">
                <span className="technique-row-name">{e.operatorName}</span>
                <span className="technique-row-meta">{e.rarity ? <Rarity n={rarityLevel(e.rarity)} /> : null}</span>
              </span>
            </Link>
            <ul className="technique-row-sources">
              {e.badges.map((b, i) => (
                <li key={i} className="technique-source">
                  <span className="synergy-source-head">
                    <SourceTag badge={{ ...b, label: draftWord(draft, b.label) }} />
                    <span className="synergy-buffs">
                      {synergyBuffs(b.sourceText, b.matchedKeyword).map((buff) => <span key={buff} className="synergy-buff">{words.buff(buff)}</span>)}
                    </span>
                  </span>
                  {b.sourceText && <p className="technique-source-text">
                    {marks(draftWord(draft, b.sourceText))?.marks.length
                      ? <CombatKeywords marks={marks}><CombatText text={draftWord(draft, b.sourceText)} /></CombatKeywords>
                      : markSynergyKeyword(draftWord(draft, b.sourceText), b.matchedKeyword)}
                  </p>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      {others.length > 0 && (
        <>
          <h3 className="technique-record-section">{t(group.type === 'class' ? 'synergy.alsoClass' : 'synergy.alsoFaction', { name })} <span className="hint">({others.length})</span></h3>
          <ul className="synergy-members">
            {others.slice(0, members).map((e) => (
              <li key={e.operatorName}>
                <Link prefetch={false} href={operatorHref(e.operatorName, null)} className="technique-record-branch-op">
                  <OperatorFace face={e} size={36} />
                  <span>{e.operatorName}</span>
                </Link>
              </li>
            ))}
          </ul>
          <LoadOnScroll shown={members} total={others.length} onMore={() => setMembers((n) => n + MEMBERS)} />
        </>
      )}
    </RecordDialog>
  );
}
