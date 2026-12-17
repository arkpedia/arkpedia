export { default } from '../../views/Weapons';
import { weaponsData } from '../../lib/pageData';
import { exportPage } from '../../lib/exportPage';

export const getStaticProps = exportPage(weaponsData);
