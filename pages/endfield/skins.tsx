export { default } from '@/endfield/views/Skins';
import { skinsData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(skinsData);
