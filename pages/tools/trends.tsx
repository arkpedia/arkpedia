import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import Trends from '@/components/trends/Trends';
import { loadRelease, readPageProps } from '@/lib/content/release';
import { withPageRows, withSiteTables } from '@/lib/content/server';
import type { Profile } from '@/lib/dps/calculator';
import type { EnemyContent } from '@/lib/enemies/enemyTypes';
import type { TrendsOperator } from '@/lib/trends/metrics';
import type { RosterOperator } from '@/lib/operators/rosterSort';
import { toolJsonLd } from '@/lib/seo/structuredData';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { TRENDS_TEXT } from '@/components/trends/strings';

interface Props {
  operators: TrendsOperator[];
  profiles: Profile[];
  /** The contents that introduced each enemy, for the Enemies view's introduction dates. */
  enemyContents: EnemyContent[];
  now: number;
  listed: boolean;
}

export default function TrendsPage({ operators, profiles, enemyContents, now, listed }: Props) {
  const t = useSiteText(TRENDS_TEXT);
  return <>
    <PageMeta title={t('page.title')} path="/tools/trends" noindex={!listed}
      description={t('page.description')}
      jsonLd={toolJsonLd({ name: t('page.title'), description: t('page.description'), path: '/tools/trends' })} />
    <PageHeader title={t('page.title')} eyebrow={t('page.eyebrow')} slim />
    <Trends operators={operators} reviewed={profiles} now={now} enemyContents={enemyContents} />
  </>;
}

// Read the same immutable roster payload as /operators, so release dates and
// stats advance together with the live content pointer.
async function bundledRoster(): Promise<TrendsOperator[]> {
  const { getAllOperators } = await import('@/lib/operators/operators');
  const { portraitStatus } = await import('@/lib/operators/operatorPortrait');
  const { rosterMetadata } = await import('@/lib/operators/rosterMetadata');
  const { obtainMethodsOf } = await import('@/lib/operators/obtainMethods');
  return getAllOperators().map(op => ({
    name: op.name, class: op.class, branch: op.branch, rarity: op.rarity, ...rosterMetadata(op), ...portraitStatus(op),
    faction: op.faction, ...(op.umbrellaFactions?.length && { umbrellaFactions: op.umbrellaFactions }),
    obtain: { methods: obtainMethodsOf(op.howToObtain) },
    isFuture: op.isFuture ?? false,
    ...(op.releaseAt && { releaseAt: op.releaseAt }),
    ...(op.releaseEstimate && { releaseEstimate: op.releaseEstimate }),
    ...(op.releaseTiming && { releaseTiming: op.releaseTiming }),
    characterInfo: op.characterInfo ? { 'Release Date': op.characterInfo['Release Date'] || '' } : null,
  }));
}

export const getStaticProps = withPageRows<Props>(async () => {
  const loaded = await loadRelease();
  const published = loaded && await readPageProps(loaded, '/operators') as {
    operators?: RosterOperator[]; sharedBannerWindows?: boolean;
  } | null | undefined;
  let operators: TrendsOperator[] = published?.operators ?? await bundledRoster();
  if (!operators.length) throw new Error('Operator roster unavailable');

  const [{ readPublicPageVisibility }, { default: archive }] = await Promise.all([
    import('@/lib/page-visibility/store'), import('@/config/dps-profiles.json'),
  ]);
  if (operators.some(op => !op.bio || op.stats === undefined || op.combatBonuses === undefined || op.hasUpgradeModule === undefined)) {
    const { communityOperators } = await import('@/lib/community/catalogues');
    const byName = new Map((await communityOperators()).map(op => [op.name, op.roster]));
    operators = operators.map(op => ({ ...byName.get(op.name), ...op }));
  }
  if (published && loaded && !published.sharedBannerWindows) {
    const { withReleasedRoster } = await import('@/lib/operators/releasedRoster');
    operators = (await withReleasedRoster({ operators: operators as RosterOperator[], __contentRelease: loaded.context })).operators;
  }
  // The Enemy handbook's own content list, from the same release as the index the view fetches.
  const handbook = loaded && await readPageProps(loaded, '/enemies') as { contents?: EnemyContent[] } | null | undefined;
  const enemyContents = handbook?.contents ?? (await import('@/lib/enemies/enemies')).getEnemyContents();
  const visibility = await readPublicPageVisibility();
  const props = await withSiteTables<Props>({
    now: Math.floor(Date.now() / 60_000) * 60_000,
    operators: operators.map(({ name, class: className, branch, rarity, stats, bio, combatBonuses, hasUpgradeModule, isFuture,
      releaseAt, releaseEstimate, releaseTiming, characterInfo, portraitPending, faction, umbrellaFactions, obtain }) => ({
      name, class: className, branch, rarity,
      // The faction and Obtained by filters. Only the methods: the welfare note is the Operators page's.
      ...(faction && { faction }), ...(umbrellaFactions?.length && { umbrellaFactions }),
      ...(obtain?.methods.length && { obtain: { methods: obtain.methods } }),
      ...(stats !== undefined && { stats }), ...(bio && { bio }),
      ...(combatBonuses !== undefined && { combatBonuses }), ...(hasUpgradeModule !== undefined && { hasUpgradeModule }),
      isFuture: isFuture ?? false, ...(portraitPending && { portraitPending }),
      ...(releaseAt && { releaseAt }), ...(releaseEstimate && { releaseEstimate }), ...(releaseTiming && { releaseTiming }),
      characterInfo: characterInfo ?? null,
    })),
    profiles: archive.operators as unknown as Profile[],
    enemyContents: enemyContents.map(({ kind, id, label, name, release_date }) => ({ kind, id, label, name, release_date })),
    listed: visibility.listed.includes('operator-trends'),
  });
  return {
    props: { ...props, ...(published && loaded && { __contentRelease: loaded.pageContext }) },
    revalidate: 60,
  };
}, ['operators', 'profiles']);
