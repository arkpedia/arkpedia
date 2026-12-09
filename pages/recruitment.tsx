import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import RecruitmentTool from '@/components/recruitment/RecruitmentTool';
import { RECRUITMENT_TEXT } from '@/components/recruitment/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { getRecruitmentPageProps, recruitmentTables, type RecruitmentProps } from '@/lib/gacha/recruitmentPageData';

export default function RecruitmentPage(props: RecruitmentProps) {
  const t = useSiteText(RECRUITMENT_TEXT);
  return <><PageMeta title={t('page.title')} description={t('page.description')} path="/recruitment" /><RecruitmentTool {...props} /></>;
}

export const getStaticProps = withContentPage("/recruitment", getRecruitmentPageProps, { tables: recruitmentTables });
