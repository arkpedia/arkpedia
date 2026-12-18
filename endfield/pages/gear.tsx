export { default } from '../views/Gear';
import { gearData } from '../lib/pageData';
import { exportPage } from '../lib/exportPage';

export const getStaticProps = exportPage(gearData);
