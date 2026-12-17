export { default } from '../views/Home';
import { homeData } from '../lib/pageData';
import { exportPage } from '../lib/exportPage';

export const getStaticProps = exportPage(homeData);
