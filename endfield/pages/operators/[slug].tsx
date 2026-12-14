import type { GetStaticPaths, GetStaticProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import data from '@/data/endfield-tier-list.json';
import { ContentImg } from '@/components/content/ContentImage';
import OperatorCredits from '@/components/operators/OperatorCredits';
import PageHeader from '@/components/ui/PageHeader';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { foldForSearch, searchRelevance } from '@/lib/search/searchNormalize';
import { SKILL_KINDS } from '@/lib/tier-list/endfieldPreview';
import preview from '@/components/community/EndfieldOperatorPreview.module.css';
import page from '@/components/operators/OperatorPage.module.css';
import GameIcon from '../../components/GameIcon';
import OperatorMedia from '../../components/OperatorMedia';
import OperatorSkills, { Traits } from '../../components/OperatorSkills';
import { Files, VoiceLines } from '../../components/OperatorRecords';
import { skillLabels, useOperatorSections } from '../../components/useOperatorSections';
import { readOperators, storyPath } from '../../lib/catalogue';
import { formatStat, operatorSlug, statNames, stats, type Operator } from '../../lib/operators';
import { readOperatorProfile, readOperatorRecord, type OperatorProfile } from '../../lib/reference';
import { operatorPageRecord, voiceCatalogue, type OperatorRecord } from '../../lib/records';
import roster from '../../components/Operators.module.css';
import styles from '../../components/Operator.module.css';

interface Props {
  operator: Operator;
  profile: OperatorProfile | null;
  record: OperatorRecord | null;
  story: string | null;
  directory: Pick<Operator, 'name' | 'image'>[];
}

export const getStaticPaths: GetStaticPaths = () => ({
  paths: readOperators().map(op => ({ params: { slug: operatorSlug(op.name) } })),
  fallback: false,
});
export const getStaticProps: GetStaticProps<Props> = ({ params }) => {
  const operators = readOperators();
  const operator = operators.find(op => operatorSlug(op.name) === params?.slug);
  if (!operator) return { notFound: true };
  const story = data.characterStories.find(entry => entry.operatorId === operator.id);
  const profile = readOperatorProfile(operator.id);
  const record = readOperatorRecord(operator.id);
  const directory = operators.map(({ name, image }) => ({ name, image }));
  return { props: { operator, profile, record: record && operatorPageRecord(record), directory, story: story ? storyPath(story.id) : null } };
};

function OperatorSearch({ directory, destination }: Pick<Props, 'directory'> & { destination: (name: string) => string }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const term = foldForSearch(query);
  const matches = term ? directory.filter(op => foldForSearch(op.name).includes(term))
    .sort((a, b) => searchRelevance(a.name, query) - searchRelevance(b.name, query)) : [];
  return <SearchInput label="Search operators" placeholder="Search operators…" value={query} onChange={setQuery}
    suggestions={matches} suggestLabel="Matching operators" emptyText="No matching operators" getKey={op => op.name}
    onPick={op => { setQuery(''); void router.push(destination(op.name)); }}
    renderSuggestion={op => <span className={styles.result}><ContentImg alreadyPinned src={op.image} width={32} height={32} alt="" />{op.name}</span>} />;
}

function Stats({ operator, profile }: Pick<Props, 'operator' | 'profile'>) {
  return <>
    <h2>Base stats · Lv {operator.details.stats.level}</h2>
    <dl className={preview.stats}>
      {stats.map(stat => <div key={stat}>
        <dt className={roster.statLabel}><GameIcon kind="stat" value={stat} />{statNames[stat]}</dt>
        <dd className={roster.statValue}>
          {formatStat(operator.details.stats[stat])}
          {profile?.primary === statNames[stat] && <span className="hint">Primary</span>}
          {profile?.secondary === statNames[stat] && <span className="hint">Secondary</span>}
        </dd>
      </div>)}
    </dl>
  </>;
}

type PageProps = Props & { operatorReturn: { href: string; label: string } };

function Workspace({ operator, story, profile, record, operatorReturn, directory }: PageProps) {
  const { id, name, rarity, image, details } = operator;
  const [expanded, setExpanded] = useState(false);
  const router = useRouter();
  const [pack, setPack] = useState<{ id: string; request: number }>();
  useEffect(() => {
    const id = router.query.voice;
    if (typeof id === 'string') setPack({ id, request: 0 });
  }, [router.query.voice]);
  const voices = useMemo(() => voiceCatalogue(record?.lines ?? [], profile?.voices ?? {}), [record, profile]);
  const { header, reading, jump, active, otherOperator } = useOperatorSections(name);
  const options = [
    { value: 'artwork', label: 'Artwork' },
    { value: 'overview', label: 'Overview' },
    { value: 'skills', label: 'Skills', group: 'Combat' },
    ...SKILL_KINDS.map(value => ({ value, label: skillLabels[value], group: 'Combat' })),
    { value: 'stats', label: 'Stats', group: 'Combat' },
    ...(record?.talents.length ? [{ value: 'talents', label: 'Talents', group: 'Combat' }] : []),
    ...(record?.potentials.length ? [{ value: 'potential', label: 'Potential', group: 'Combat' }] : []),
    ...(record?.files.length ? [{ value: 'files', label: 'Files', group: 'Records' }] : []),
    ...(record?.lines.length ? [{ value: 'voiceLines', label: 'Voice lines', group: 'Records' }] : []),
  ];
  function voiceLines(language?: string) {
    if (language) setPack(previous => ({ id: language, request: (previous?.request ?? 0) + 1 }));
    jump('voiceLines');
  }
  function section(key: string) {
    return { 'data-operator-section': key, id: `operator-${key}`, tabIndex: -1, className: `op-section ${page.section}` };
  }
  const introduction = record?.files.find(file => file.title === 'HUMAN RESOURCES SUMMARY')?.text.split(/\n\n/)[0] || profile?.profile;
  const expandLabel = expanded ? 'Restore artwork width' : 'Widen information panel';
  return <div data-expanded={expanded || undefined} className={`${page.frame} ${styles.workspace}${expanded ? ` ${page.infoExpanded}` : ''}`}>
    <Head>
      <title>{`${name} | Operators | Endfield | Arkpedia`}</title>
      <meta name="description" key="description" content={`${name} in Arknights: Endfield. ${rarity}-star ${details.element} ${details.profession}, stats, skills, voice lines, files and artwork.`} />
      {record?.audioCredit?.source && <meta name="referrer" content="no-referrer" />}
    </Head>
    <PageHeader slim inlineTrail back={operatorReturn} eyebrow="Endfield // Operators" title={name}
      actions={<OperatorSearch directory={directory} destination={otherOperator} />} />
    <main id="main" className={page.page}>
      <div className={page.gallery} id="operator-art" tabIndex={-1}>
        <OperatorMedia id={id} name={name} portrait={image} potential={profile?.potentialArt} />
      </div>
      <div className={page.splitRail}>
        <button type="button" aria-pressed={expanded} aria-label={expandLabel} title={expandLabel} onClick={() => setExpanded(!expanded)}>
          <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d={expanded ? 'M7 4l6 6-6 6' : 'M13 4l-6 6 6 6'} />
          </svg>
        </button>
      </div>
      <div className={page.details}>
        <div className={page.panelHeader} ref={header}>
          <div className={page.hero}>
            <div className={page.identity}>
              <div className="op-header-flex">
                <div className="op-header-text">
                  <div className="op-name-row">
                    <div className="op-sticky-meta">
                      <Rarity n={rarityLevel(rarity)} className={styles.full} format="stars" />
                      <Rarity n={rarityLevel(rarity)} className={styles.compact} />
                      <span className={page.classLabel}><GameIcon kind="profession" value={details.profession} />{details.profession}</span>
                      <span className={page.classLabel}><GameIcon kind="element" value={details.element} />{details.element}</span>
                    </div>
                    <nav className={page.sectionMenu} aria-label="Operator sections">
                      <StyledSelect label="Jump to" align="end" value={active} options={options} onChange={jump} />
                    </nav>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className={page.area} ref={reading} tabIndex={0} aria-label={`${name} information`} role="region">
          <div className={page.content}>
            <section {...section('overview')} aria-label="Overview">
              <div className={page.skillHeading}>
                <h2>Overview</h2>
                <div className={styles.shortcut}>
                  <button className="ghost btn-sm" type="button" onClick={() => jump('skills')}>Skills ↓</button>
                  {!!record?.files.length && <button className="ghost btn-sm" type="button" onClick={() => jump('files')}>Files ↓</button>}
                </div>
              </div>
              {introduction && <p className={page.review}>{introduction}</p>}
              <div className={styles.tags}>
                {profile?.tags.map(tag => <Link className="label-tag" key={tag} title={`Operators with ${tag}`} prefetch={false}
                  href={`/operators?role=${encodeURIComponent(tag)}`}>{tag}</Link>)}
              </div>
              <div className={styles.actions}>
                {profile && <Link className="ghost btn-sm" prefetch={false} href={`/weapons?type=${encodeURIComponent(profile.weaponType)}`}>
                  <GameIcon kind="weapon" value={profile.weaponType} />{profile.weaponType}
                </Link>}
                {story && <Link prefetch={false} href={story} className="ghost btn-sm">Story art</Link>}
              </div>
              <OperatorCredits artwork={{ illustrator: null, originalDesigner: null }} variants={[]} voicePacks={voices.data.packs}
                onVoiceLines={record?.lines.length ? voiceLines : undefined} />
            </section>
            <section {...section('skills')}><OperatorSkills operator={operator} record={record} /></section>
            <section {...section('stats')}><Stats operator={operator} profile={profile} /></section>
            {!!record?.talents.length && <section {...section('talents')}><h2>Talents</h2><Traits items={record.talents} /></section>}
            {!!record?.potentials.length && <section {...section('potential')}><h2>Potential</h2><Traits items={record.potentials} /></section>}
            {!!record?.files.length && <div {...section('files')}><Files files={record.files} /></div>}
            {!!record?.lines.length && <div {...section('voiceLines')}>
              <VoiceLines id={id} source={record.audioCredit?.source} catalogue={voices} request={pack} />
            </div>}
          </div>
        </div>
      </div>
    </main>
  </div>;
}

export default function OperatorPage(props: PageProps) {
  return <Workspace key={props.operator.id} {...props} />;
}
