export { default } from '@/endfield/views/Calendar';
import { calendarData } from '@/endfield/lib/pageData';
import { endfieldPage } from '@/lib/edition/endfieldPages';

export const getStaticProps = endfieldPage(calendarData);
