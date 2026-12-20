export { default } from '@/endfield/views/Gear';
import { gearData } from '@/endfield/lib/pageData';
import { withPageRows } from '@/lib/content/server';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = withPageRows(endfieldPage(gearData), ['gear', 'sets']);
