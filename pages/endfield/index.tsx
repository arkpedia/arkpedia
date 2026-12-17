export { default } from '@/endfield/views/Home';
import { homeData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(homeData);
