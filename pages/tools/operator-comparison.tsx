import type { GetStaticProps } from 'next';
import OperatorComparison, { type ComparisonOperator } from '@/components/operator-comparison/OperatorComparison';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import { loadRelease, readPageProps } from '@/lib/content/release';
import { withSiteTables } from '@/lib/content/server';
import { rosterStats, type RosterOperator } from '@/lib/operators/rosterSort';
import { readPublicPageVisibility } from '@/lib/page-visibility/store';
import { toolJsonLd } from '@/lib/seo/structuredData';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from '@/components/operators/strings';

interface Props {
  operators: ComparisonOperator[];
  listed: boolean;
}

export default function OperatorComparisonPage({ operators, listed }: Props) {
  const text = useSiteText(OPERATOR_TEXT);
  return <>
    <PageMeta title={text('compare.pageTitle')} path="/tools/operator-comparison" noindex={!listed}
      description="Compare Arknights operators side by side and see how their base stats differ from a baseline operator."
      jsonLd={toolJsonLd({
        name: 'Operator Comparison',
        description: 'Compare Arknights operators side by side and see how their base stats differ from a baseline operator.',
        path: '/tools/operator-comparison',
      })} />
    <PageHeader title={text('compare.pageTitle')} eyebrow={text('compare.eyebrow')} slim />
    <OperatorComparison operators={operators} />
  </>;
}

export const getStaticProps: GetStaticProps<Props> = async () => {
  const loaded = await loadRelease();
  const published = loaded && await readPageProps(loaded, '/operators') as { operators?: RosterOperator[] } | null | undefined;
  let operators: ComparisonOperator[];
  if (published?.operators?.length) {
    const roster = published.operators;
    const fallback = roster.some(operator => operator.stats === undefined)
      ? await import('@/lib/community/catalogues').then(async ({ communityOperators }) =>
          new Map((await communityOperators()).map(operator => [operator.name, operator.roster?.stats])))
      : undefined;
    operators = roster.map(({ name, class: className, branch, rarity, portraitPending, stats }) => ({
      name, class: className, branch, rarity, ...(portraitPending && { portraitPending }),
      stats: stats === undefined ? fallback?.get(name) ?? null : stats,
    }));
  } else {
    const [{ getAllOperators }, { portraitStatus }] = await Promise.all([
      import('@/lib/operators/operators'), import('@/lib/operators/operatorPortrait'),
    ]);
    operators = getAllOperators().map(operator => ({
      name: operator.name, class: operator.class, branch: operator.branch, rarity: operator.rarity,
      ...portraitStatus(operator), stats: rosterStats(operator.stats),
    }));
  }
  if (!operators.length) throw new Error('Operator roster unavailable');
  const visibility = await readPublicPageVisibility();
  const props = await withSiteTables({ operators, listed: visibility.listed.includes('operator-comparison') });
  return { props: { ...props, ...(published?.operators?.length && loaded && { __contentRelease: loaded.context }) }, revalidate: 60 };
};
