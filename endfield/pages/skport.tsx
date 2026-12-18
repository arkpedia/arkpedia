export { default } from '../views/Skport';
import { skportData } from '../lib/pageData';
import { exportPage } from '../lib/exportPage';

export const getStaticProps = exportPage(skportData);
