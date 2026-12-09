import { useAccountActions } from './AccountActions';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_TEXT } from './strings';

/*
 * The shared account import/export dialog opens over its caller, preserving its view and scroll.
 */
export default function DataLink() {
  const actions = useAccountActions(), text = useSiteText(ACCOUNT_TEXT);
  return (
    <button type="button" className="ghost btn-sm data-link" aria-haspopup="dialog" onClick={() => actions.open('import')}>{text('data.open')}</button>
  );
}
