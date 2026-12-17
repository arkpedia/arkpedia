export { default } from '../../views/Operators';
import { operatorsData } from '../../lib/pageData';
import { exportPage } from '../../lib/exportPage';

export const getStaticProps = exportPage(operatorsData);
