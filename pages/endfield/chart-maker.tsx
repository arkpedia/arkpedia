import type { GetStaticProps } from 'next';
import ChartMakerPage, { getStaticProps as chartProps } from '../polls/chart-maker';

/** The chart maker in Arkpedia Endfield: /polls/chart-maker's own page and data. */
export default ChartMakerPage;
export const getStaticProps: GetStaticProps = chartProps;
