import { useSiteText } from '@/lib/i18n/useSiteText';
import { SectionHelp } from './SectionHelp';
import { PULLS_TEXT } from './strings';

export function SkinsHelp() {
  const text = useSiteText(PULLS_TEXT);
  return <SectionHelp title={text('skinsHelp.title')} links={[{label:text('skinsHelp.linkSelector'),selector:'.skin-plan-main'},{label:text('skinsHelp.linkReserve'),selector:'.skin-plan-extra'}]}>
    <ol><li>{text('skinsHelp.step1')}</li><li>{text('skinsHelp.step2')}</li><li>{text('skinsHelp.step3')}</li></ol>
    <p>{text('skinsHelp.rotations')}</p>
    <p>{text('skinsHelp.estimates')}</p>
    <p>{text('skinsHelp.counting')}</p>
    <p>{text('skinsHelp.reserved')}</p>
    <p>{text('skinsHelp.extra')}</p>
  </SectionHelp>;
}
