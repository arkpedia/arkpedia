import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

/** Source credits use revision-pinned HTTPS wiki links; render text safely as React children. */
function SourceCredit({ credit }: { credit: string }) {
  const text = useSiteText(OPERATOR_TEXT);
  return credit.split(/(\[https:\/\/arknights\.wiki\.gg\/[^\]]+\])/g).map((part, index) =>
    /^\[https:\/\/arknights\.wiki\.gg\//.test(part)
      ? <a key={index} href={part.slice(1, -1)} target="_blank" rel="noopener noreferrer">{text('translation.source')}</a>
      : part,
  );
}

/** Inspect the affected text, not just the operator's release region. */
export default function TranslationNote({ region, credit, text, native }: { native?: boolean; region?: 'CN' | 'Global'; credit?: string; text: unknown }) {
  const say = useSiteText(OPERATOR_TEXT);
  if (native || (region !== 'CN' && !credit)) return null;
  const content = JSON.stringify(text, (key, value) => key === 'icon' || key === 'rawName' ? undefined : value) ?? '';
  if (!content || content === 'null') return null;
  const incomplete = /\p{Script=Han}/u.test(content);
  return <p className="hint">{incomplete ? say('translation.incomplete') : say('translation.fan')} · <a href="https://github.com/ArknightsAssets/ArknightsGamedata/tree/master/cn/gamedata/excel" target="_blank" rel="noopener noreferrer">{say('translation.fromCn')}</a>
    {credit ? <> · {say('translation.supplement')} <SourceCredit credit={credit} /></> : incomplete ? '' : ` · ${say('translation.uncredited')}`}</p>;
}
