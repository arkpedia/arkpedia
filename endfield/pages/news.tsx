export { default } from '../views/News';
import { newsData } from '../lib/pageData';
import { exportPage } from '../lib/exportPage';

export const getStaticProps = exportPage(newsData);
