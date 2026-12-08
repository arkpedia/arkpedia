import OperatorGameIcon from './OperatorGameIcon';
import { highlightStats } from '../ui/HighlightedText';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

const icons: Record<string, string> = {
  hp: 'hp', 'max hp': 'hp', atk: 'atk', def: 'def', res: 'res',
  'dp cost': 'cost', 'redeployment time': 'redeploy', 'attack speed': 'aspd',
};

/** Replace labels in stat lists, while preserving the full upgrade wording and units. */
export default function OperatorStatModifiers({ text }: { text: string | null | undefined }) {
  const say = useSiteText(OPERATOR_TEXT);
  return <>{(text ?? '').split(/(\b(?:Elite [012]|E[012]|Max HP|HP|ATK|DEF|RES|DP cost|Redeployment time|Attack speed)\b)/gi).map((part, index) => {
    const elite = /^(?:Elite |E)([012])$/i.exec(part);
    if (elite) return <OperatorGameIcon essential={`Elite ${elite[1]}`} key={index} label={say('statsPanel.elite', { elite: elite[1] })} size={24} />;
    const icon = icons[part.toLowerCase()];
    return icon ? <OperatorGameIcon key={index} label={part} src={`/stat-icons/${icon}.webp`} size={22} /> : <span key={index}>{highlightStats(part)}</span>;
  })}</>;
}
