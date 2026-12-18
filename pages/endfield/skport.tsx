export { default } from '@/endfield/views/Skport';
import { skportData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(skportData);
