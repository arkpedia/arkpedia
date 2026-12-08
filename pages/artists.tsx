import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import CreditDatabase, { type CreditPageProps } from '@/components/operators/CreditDatabase';
import { withContentPage } from '@/lib/content/server';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import { creditDatabase, upgradeCreditProps } from '@/lib/operators/creditDatabase';
export default function Page(props: CreditPageProps) {
  const text = useSiteText(OPERATOR_TEXT);
  return <><PageMeta title={text('credits.artists')} description="Arknights illustrators and the operators and outfits each one drew." path="/artists" /><CreditDatabase {...props} kind="artists" /></>;
}
// This builder reads operator files. Until a content release publishes the route,
// retain the populated build snapshot instead of rebuilding without data/ during ISR.
// `now`, the CN-only filter's first paint, is the request's clock (contentPageClock).
export const getStaticProps: GetStaticProps<CreditPageProps> = withContentPage<CreditPageProps>('/artists', async () => ({ props: creditDatabase('artists') }),
  // A release from before the filters holds the old shape: upgrade it (upgradeCreditProps).
  { finalize: async props => ({ ...props, ...upgradeCreditProps(props) }) });
