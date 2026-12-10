import OperatorGameIcon from './OperatorGameIcon';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

export default function SkillRank({ rank }: { rank: string }) {
  const text = useSiteText(OPERATOR_TEXT);
  return /^M[123]$/.test(rank)
    ? <OperatorGameIcon src={`/essential-icons/${rank}.webp`} label={text('skillRank.mastery', { level: rank.slice(1) })} size={24} color />
    : <span>{rank}</span>;
}
