export { default } from '@/endfield/views/Archive';
import { archiveData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(archiveData);
