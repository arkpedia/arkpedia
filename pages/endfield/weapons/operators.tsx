export { default } from '@/endfield/views/WeaponOperators';
import { weaponOperatorsData } from '@/endfield/lib/pageData';
import { withPageRows } from '@/lib/content/server';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = withPageRows(endfieldPage(weaponOperatorsData), ['weapons', 'operators']);
