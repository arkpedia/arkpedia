export { default } from '../../views/WeaponOperators';
import { weaponOperatorsData } from '../../lib/pageData';
import { exportPage } from '../../lib/exportPage';

export const getStaticProps = exportPage(weaponOperatorsData);
