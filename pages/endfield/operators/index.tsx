export { default } from '@/endfield/views/Operators';
import { operatorsData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(operatorsData);
