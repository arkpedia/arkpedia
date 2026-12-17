import type { GetStaticProps } from 'next';
import TierListPage, { getStaticProps as tierListProps } from '../polls/tier-list';

/** The tier list maker in Arkpedia Endfield: /polls/tier-list's own page and data. */
export default TierListPage;
export const getStaticProps: GetStaticProps = tierListProps;
