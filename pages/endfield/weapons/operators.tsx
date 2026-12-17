export { default } from '@/endfield/views/WeaponOperators';
import { weaponOperatorsData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(weaponOperatorsData);
