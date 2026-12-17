export { default } from '@/endfield/views/News';
import { newsData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(newsData);
