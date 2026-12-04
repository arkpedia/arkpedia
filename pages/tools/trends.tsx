import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import Trends from '@/components/trends/Trends';
import type { GetStaticProps } from 'next';
import { loadRelease, readPageProps } from '@/lib/content/release';
import { withSiteTables } from '@/lib/content/server';
import type { Profile } from '@/lib/dps/calculator';
import type { EnemyContent } from '@/lib/enemies/enemyTypes';
import type { TrendsOperator } from '@/lib/trends/metrics';
import type { RosterOperator } from '@/lib/operators/rosterSort';
import { toolJsonLd } from '@/lib/seo/structuredData';

interface Props {
  operators: TrendsOperator[];
  profiles: Profile[];
  /** The contents that introduced each enemy, for the Enemies view's introduction dates. */
  enemyContents: EnemyContent[];
  now: number;
  listed: boolean;
}

export default function TrendsPage({ operators, profiles, enemyContents, now, listed }: Props) {
  return <>
    <PageMeta title="Trends" path="/tools/trends" noindex={!listed}
      description="Plot Arknights operator stats, skill bonuses and community stats across Global release dates, and compare enemy stats by introduction date."
      jsonLd={toolJsonLd({
        name: 'Trends',
        description: 'Plot Arknights operator stats, skill bonuses and community stats across Global release dates, and compare enemy stats by introduction date.',
        path: '/tools/trends',
      })} />
    <PageHeader title="Trends" eyebrow="Tools // Operator and enemy statistics" slim />
    <Trends operators={operators} reviewed={profiles} now={now} enemyContents={enemyContents} />
  </>;
}

// Read the same immutable roster payload as /operators, so release dates and
// stats advance together with the live content pointer.
async function bundledRoster(): Promise<TrendsOperator[]> {
  const { getAllOperators } = await import('@/lib/operators/operators');
  const { portraitStatus } = await import('@/lib/operators/operatorPortrait');
  const { rosterMetadata } = await import('@/lib/operators/rosterSort');
  return getAllOperators().map(op => ({
    name: op.name, class: op.class, branch: op.branch, rarity: op.rarity, ...rosterMetadata(op), ...portraitStatus(op),
    isFuture: op.isFuture ?? false,
    ...(op.releaseAt && { releaseAt: op.releaseAt }),
    ...(op.releaseEstimate && { releaseEstimate: op.releaseEstimate }),
    ...(op.releaseTiming && { releaseTiming: op.releaseTiming }),
    characterInfo: op.characterInfo ? { 'Release Date': op.characterInfo['Release Date'] || '' } : null,
  }));
}

export const getStaticProps: GetStaticProps<Props> = async () => {
  const loaded = await loadRelease();
  const published = loaded && await readPageProps(loaded, '/operators') as {
    operators?: RosterOperator[]; releaseScheduleResolved?: boolean;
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
  if (published && !published.releaseScheduleResolved) {
    const { resolveOperatorDebut } = await import('@/lib/operators/operatorReleaseSchedule');
    operators = operators.map(op => resolveOperatorDebut(op as RosterOperator));
  }
  // The Enemy handbook's own content list, from the same release as the index the view fetches.
  const handbook = loaded && await readPageProps(loaded, '/enemies') as { contents?: EnemyContent[] } | null | undefined;
  const enemyContents = handbook?.contents ?? (await import('@/lib/enemies/enemies')).getEnemyContents();
  const visibility = await readPublicPageVisibility();
  const props = await withSiteTables<Props>({
    now: Math.floor(Date.now() / 60_000) * 60_000,
    operators: operators.map(({ name, class: className, branch, rarity, stats, bio, combatBonuses, hasUpgradeModule, isFuture,
      releaseAt, releaseEstimate, releaseTiming, characterInfo, portraitPending }) => ({
      name, class: className, branch, rarity,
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
    props: { ...props, ...(published && loaded && { __contentRelease: loaded.context }) },
    revalidate: 60,
  };
};
