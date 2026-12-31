import { useState } from 'react';
import { createPortal } from 'react-dom';
import ImportDialog from '@/components/account/ImportDialog';
import Image, { ContentImg } from '@/components/content/ContentImage';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { getMaterialIconPath } from '@/lib/operators/operatorIconPaths';
import { formatNumber } from '@/lib/pulls/format';
import { packOriginite, type PlannedPack } from '@/lib/pulls/paidPacks';
import { RewardAmount } from './RewardAmount';
import { PULLS_TEXT } from './strings';
import styles from './PaidPacks.module.css';

export default function PackPreview({ pack, onClose }: { pack: PlannedPack; onClose: () => void }) {
  const text = useSiteText(PULLS_TEXT);
  const [unavailable, setUnavailable] = useState(false);
  return createPortal(<ImportDialog title={pack.name} className={styles.preview} onClose={onClose}>
    {pack.nameCn && pack.nameCn !== pack.name && <p lang="zh-CN">{pack.nameCn}</p>}
    {pack.predictedPricing && <p className={styles.predicted}>{[pack.projectedEvent,
      pack.priceCny && text('packs.cnPrice', { price: formatNumber(pack.priceCny) }), text('packs.predicted')].filter(Boolean).join(' · ')}</p>}
    {pack.art && !unavailable
      ? <ContentImg className={styles.art} src={pack.art} alt={text('packs.art', { name: pack.name })}
          onError={() => setUnavailable(true)} />
      : <p className="hint">{text('packs.noArt')}</p>}
    {pack.topup ? <div className={styles.bonuses}>
      <span>{text('packs.first')}</span><RewardAmount resource="op" amount={pack.originitePrime + pack.topup.first} />
      <span>{text('packs.repeat')}</span><RewardAmount resource="op" amount={pack.originitePrime + pack.topup.repeat} />
      <strong>{text(pack.bonus === 'unknown' ? 'packs.assumed' : 'packs.next')}</strong><RewardAmount resource="op" amount={packOriginite(pack, 1)} />
      <small>{text(pack.bonus === 'available' ? 'packs.bonusAvailable' : pack.bonus === 'used' ? 'packs.bonusUsed' : 'packs.bonusUnknown')}</small>
    </div> : <ul className={styles.items}>
      {pack.contents?.map(({ name, count, hasIcon }, index) => {
        const icon = hasIcon && getMaterialIconPath(name);
        return <li key={index}>{icon && <Image src={icon} width={28} height={28} alt="" />}
          <span>{formatNumber(count)} × {name}</span></li>;
      })}
    </ul>}
    {pack.condition && <p className="hint">{pack.condition}</p>}
  </ImportDialog>, document.body);
}
