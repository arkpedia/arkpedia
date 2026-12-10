import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import RecruitmentTool from '@/components/recruitment/RecruitmentTool';
import { RECRUITMENT_TEXT } from '@/components/recruitment/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { getRecruitmentPageProps, recruitmentTables, type RecruitmentProps } from '@/lib/gacha/recruitmentPageData';

export default function RecruitmentPopout(props: RecruitmentProps) {
  const t = useSiteText(RECRUITMENT_TEXT);
  return <><PageMeta title={t('page.title')} description={t('popout.description')} path="/recruitment" noindex /><RecruitmentTool {...props} compact /></>;
}

RecruitmentPopout.hideSiteChrome = true;

export const getStaticProps = withContentPage("/recruitment/popout", getRecruitmentPageProps, { tables: recruitmentTables });
