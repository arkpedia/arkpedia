export { default } from '../views/Skins';
import { skinsData } from '../lib/pageData';
import { exportPage } from '../lib/exportPage';

export const getStaticProps = exportPage(skinsData);
