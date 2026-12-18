export { default } from '@/endfield/views/Gear';
import { gearData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(gearData);
