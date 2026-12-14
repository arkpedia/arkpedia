import type { ReactNode } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import type { PollId, PublicPoll } from '@/lib/polls/settings';
import { usePublicPolls } from '@/lib/polls/usePublicPolls';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { POLLS_TEXT } from './strings';

export default function PollGate({ id, allowClosed = false, children }: { id: PollId; allowClosed?: boolean; children: (poll: PublicPoll) => ReactNode }) {
  const { polls, error } = usePublicPolls(), poll = polls?.[id];
  const text = useSiteText(POLLS_TEXT);
  if (poll && (poll.open || poll.results || allowClosed)) return <>{children(poll)}</>;
  return <><PageHeader slim eyebrow={text('gate.eyebrow')} back={{href:'/polls',label:text('gate.back')}} title={poll ? text(`name.${id}`) : text('gate.title')}/>
    <main><div className="notice" role="status">{error ? text('gate.loadFailed') : !polls ? text('gate.loading') :
      poll ? text('gate.closed') : text('gate.unavailable')}</div></main></>;
}
