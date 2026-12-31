import type { AnnouncedOperator } from '@/lib/gacha/headhuntingBanners';
import { useSiteText } from '@/lib/i18n/useSiteText';
import ModalDialog from '@/components/ui/ModalDialog';
import Rarity from '@/components/ui/Rarity';
import { GACHA_TEXT } from '@/components/gacha/strings';

/** The announcement has no character ID to fetch a full operator preview with. */
export default function AnnouncedOperatorPreview({ operator, onClose }: { operator: AnnouncedOperator; onClose: () => void }) {
  const text = useSiteText(GACHA_TEXT);
  return (
    <ModalDialog onClose={onClose} ariaLabel={operator.name}>
      <h2>{operator.name} <span lang="zh-CN">{operator.cnName}</span></h2>
      <p><Rarity n={operator.rarity} /> {operator.class} · {operator.branch}</p>
      <p>{text(operator.acquisition === 'event' ? 'lineup.eventOnly' : 'lineup.cnFeatured')}</p>
      <div className="modal-actions"><button type="button" className="ghost" onClick={onClose}>{text('lineup.close')}</button></div>
    </ModalDialog>
  );
}
