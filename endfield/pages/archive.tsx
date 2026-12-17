export { default } from '../views/Archive';
import { archiveData } from '../lib/pageData';
import { exportPage } from '../lib/exportPage';

export const getStaticProps = exportPage(archiveData);
