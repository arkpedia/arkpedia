export { default } from '@/endfield/views/Weapons';
import { weaponsData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(weaponsData);
