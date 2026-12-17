import type { GetStaticProps } from 'next';
import MusicPage, { getStaticProps as musicProps } from '../../music';

/** The Sound Archive in Arkpedia Endfield: /music's own page and data, at this edition's address
 *  (lib/edition/routes.ts). */
export default MusicPage;
export const getStaticProps: GetStaticProps = musicProps;
