export { default } from '@/endfield/views/Weapons';
import { weaponsData } from '@/endfield/lib/pageData';
import { withPageRows } from '@/lib/content/server';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = withPageRows(endfieldPage(weaponsData), ['weapons']);
