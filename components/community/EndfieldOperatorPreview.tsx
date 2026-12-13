import { useContext, useEffect, useState, type ReactNode } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { useContentUrl } from '@/lib/content/context';
import { SOURCE_LANGUAGE } from '@/lib/i18n/siteText';
import { SiteTextContext, useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import type { TierItem } from '@/lib/tier-list/catalogue';
import {
  cachedEndfieldPreviews, ENDFIELD_PREVIEWS, isEndfieldDetails, loadEndfieldPreviews, SKILL_KINDS,
  type EndfieldDetails, type EndfieldPreviews, type EndfieldSkillKind,
} from '@/lib/tier-list/endfieldPreview';
import { TIER_LIST_TEXT } from '@/lib/tier-list/strings';
import styles from './EndfieldOperatorPreview.module.css';

function Skills({ details }: { details: EndfieldDetails }) {
  const [kind, setKind] = useState<EndfieldSkillKind>('basic');
  const op = useSiteText(OPERATOR_TEXT), text = useSiteText(TIER_LIST_TEXT);
  const { lang } = useContext(SiteTextContext);
  const skill = details.skills.find(entry => entry.kind === kind)!;
  return <>
    <Tabs id="endfield-skill" className={styles.tabs} label={op('section.skills')} value={kind} onChange={setKind}
      options={SKILL_KINDS.map(value => ({ value, label: text(`efPreview.${value}`) }))} />
    <section {...tabPanelProps('endfield-skill', kind)} tabIndex={0} className={styles.skill}>
      <div className={styles.skillTitle}>
        <h3 lang={SOURCE_LANGUAGE}>{skill.name}</h3>
        <span className="label-tag">{op('skills.levelValue', { level: skill.level })}{lang !== SOURCE_LANGUAGE && ` · ${SOURCE_LANGUAGE.toUpperCase()}`}</span>
      </div>
      <p lang={SOURCE_LANGUAGE}>{skill.description}</p>
    </section>
  </>;
}

function EndfieldRecord({ item, url }: { item: TierItem; url: string }) {
  const [table, setTable] = useState<EndfieldPreviews | null | undefined>(() => cachedEndfieldPreviews(url));
  const [attempt, setAttempt] = useState(0);
  const op = useSiteText(OPERATOR_TEXT), text = useSiteText(TIER_LIST_TEXT);
  const format = new Intl.NumberFormat(useSiteLocale(), { maximumFractionDigits: 2 });
  useEffect(() => {
    let active = true;
    loadEndfieldPreviews(url).then(
      records => { if (active) setTable(records); },
      () => { if (active) setTable(null); },
    );
    return () => { active = false; };
  }, [url, attempt]);

  const details = table?.[item.id];
  const available = isEndfieldDetails(details);
  return <>
    <div className={styles.summary}>
      <ContentImg className={styles.portrait} src={item.image} alt="" width={180} height={180} />
      {available ? <div className={styles.basics}>
        <span lang={SOURCE_LANGUAGE} className="label-tag">{details.profession} · {details.element}</span>
        <h3>{text('efPreview.base', { level: details.stats.level })}</h3>
        <dl className={styles.stats}>
          {(['hp', 'atk', 'strength', 'agility', 'intellect', 'will'] as const).map(stat => (
            <div key={stat}>
              <dt>{stat === 'hp' || stat === 'atk' ? op(`stat.${stat}`) : text(`efPreview.${stat}`)}</dt>
              <dd>{format.format(details.stats[stat])}</dd>
            </div>
          ))}
        </dl>
      </div> : <div role="status">
        <p>{table === undefined ? op('preview.loading') : text('efPreview.unavailable')}</p>
        {table === null && <button type="button" className="ghost btn-sm" onClick={() => {
          setTable(undefined);
          setAttempt(count => count + 1);
        }}>{op('roster.community.retry')}</button>}
      </div>}
    </div>
    {available && <Skills details={details} />}
  </>;
}

export default function EndfieldOperatorPreview({ item, navigation, onClose }: {
  item: TierItem; navigation?: ReactNode; onClose: () => void;
}) {
  const contentUrl = useContentUrl();
  // Older content releases have no table. Their portraits use this deployment’s
  // generated file instead of first requesting a missing release URL.
  const url = item.efPreviews ? contentUrl(ENDFIELD_PREVIEWS) : ENDFIELD_PREVIEWS;
  return (
    <ImportDialog title={item.name} titleLang={SOURCE_LANGUAGE} titleSuffix={<Rarity n={rarityLevel(item.rarity)} />}
      className={styles.dialog} actions={navigation} onClose={onClose}>
      <EndfieldRecord key={url} item={item} url={url} />
    </ImportDialog>
  );
}
