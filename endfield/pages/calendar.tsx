export { default } from '../views/Calendar';
import { calendarData } from '../lib/pageData';
import { exportPage } from '../lib/exportPage';

export const getStaticProps = exportPage(calendarData);
