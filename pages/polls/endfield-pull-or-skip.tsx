import PullPollPage from '@/components/community/PullPollPage';
import PageMeta from '@/components/layout/PageMeta';
import { ENDFIELD_POLL, endfieldBanners } from '@/lib/polls/endfield';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { POLLS_TEXT } from '@/components/community/strings';

export default function EndfieldPullOrSkip() {
  const text = useSiteText(POLLS_TEXT);
  return <PullPollPage edition={ENDFIELD_POLL} banners={endfieldBanners} now={0}>
    <PageMeta title={text(`name.${ENDFIELD_POLL}`)} description={text('endfield.metaDescription')} path="/polls/endfield-pull-or-skip" noindex/>
  </PullPollPage>;
}
