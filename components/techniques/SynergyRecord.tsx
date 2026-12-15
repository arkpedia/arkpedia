import { useClassWord } from '@/components/operators/classStrings';
import { useQuotedEffects } from '@/lib/i18n/useQuotedEffects';
import { SynergySources } from './SynergySources';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import RecordDialog from '@/components/ui/RecordDialog';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { operatorHref } from '@/lib/operators/operatorHref';
import type { SynergyGroup } from '@/lib/techniques/buildSynergyGroups';
import { OperatorFace } from './OperatorFaces';
import SynergyEmblem from './SynergyEmblem';
import { useTechniqueText } from './useTechniqueText';
import { recordTextLookups } from '@/lib/i18n/useOperatorRecordText';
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
  const book = useQuotedEffects(null);
  const classWord = useClassWord();
  const fallback = useMemo(() => recordTextLookups(null, draft), [draft]);
  const official = useOfficialRecordNames();
  const faction = group.type === 'faction' ? official.faction(group.name) : null;
  const name = faction ?? (group.type === 'class' ? classWord(group.name) : group.name);
  const { t } = words;
  const [members, setMembers] = useState(MEMBERS);
  const givers = group.entries.filter((e) => e.isContributor);
  const others = group.entries.filter((e) => !e.isContributor);
  const kind = t(group.type === 'class' ? 'synergies.class' : 'synergies.faction');

  return (
    <RecordDialog label={t('synergy.label', { name })} onClose={onClose} className="technique-record" originFromFocus>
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
                <span className="technique-row-name">{official.operatorName(e.operatorName)}</span>
                <span className="technique-row-meta">{e.rarity ? <Rarity n={rarityLevel(e.rarity)} /> : null}</span>
              </span>
            </Link>
            <SynergySources entry={e} book={book} fallback={fallback} />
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
                  <span>{official.operatorName(e.operatorName)}</span>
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
