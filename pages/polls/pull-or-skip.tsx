import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import PullPollPage, { type PullPollProps } from '@/components/community/PullPollPage';
import { withContentPage } from '@/lib/content/server';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { POLLS_TEXT } from '@/components/community/strings';

export default function PullOrSkip(props: PullPollProps) {
  const text = useSiteText(POLLS_TEXT);
  return <PullPollPage {...props}>
    <PageMeta title={text('pull.metaTitle')} description={text('pull.metaDescription')} path="/polls/pull-or-skip"/>
  </PullPollPage>;
}
export const getStaticProps:GetStaticProps<PullPollProps> = withContentPage<PullPollProps>('/polls/pull-or-skip',async()=>{
  const {pullPollPageCatalogue} = await import('@/lib/polls/pull-poll-catalogue');
  return {props:await pullPollPageCatalogue()};
},{bundledWhenUnpublished:true,finalize:async props=>{
  const { compatiblePollBanners, pullPollPortraits } = await import('@/lib/polls/pull-poll-catalogue');
  const banners = await compatiblePollBanners(props.banners, props);
  return { ...props, banners, portraits: props.portraits ?? await pullPollPortraits(banners) };
}});
