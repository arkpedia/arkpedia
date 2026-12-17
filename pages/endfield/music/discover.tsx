import type { GetStaticProps } from 'next';
import MusicDiscover, { getStaticProps as discoverProps } from '../../music/discover';

/** Discover in Arkpedia Endfield: /music/discover's own page and data. */
export default MusicDiscover;
export const getStaticProps: GetStaticProps = discoverProps;
