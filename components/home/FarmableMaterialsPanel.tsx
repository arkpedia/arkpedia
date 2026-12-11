import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { activeEventFarming } from '@/lib/farming/eventFarming';
import type { FarmingMaterial } from '@/lib/farming/farmingTypes';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from './strings';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

/** More than one active event may offer the same material. */
function farmLocationLabel(material: FarmingMaterial): string {
  return [...new Set(material.stages.map(stage => stage.label))].join(' · ');
}

/** `now` is the homepage's request clock on first paint and reader clock after mount. */
export default function FarmableMaterialsPanel({
  materials: allMaterials, now, canFarmEventCurrency, showHeaderLink = true,
}: {
  materials: FarmingMaterial[];
  now: number;
  canFarmEventCurrency: boolean;
  showHeaderLink?: boolean;
}) {
  const t = useSiteText(HOME_TEXT);
  const { itemName } = useOfficialRecordNames();
  const materials = activeEventFarming(allMaterials, now);
  if (materials.length === 0) {
    return (
      <section className="front-panel front-home-panel front-farmable-panel">
        <div className="front-panel-head">
          <h2 className="section-title">{t('farmable.title')}</h2>
          {showHeaderLink && <Link prefetch={false} href="/farming" className="front-panel-link">{t('farmable.guide')}</Link>}
        </div>
        <p className="hint">{t(canFarmEventCurrency ? 'farmable.noneShop' : 'farmable.none')}</p>
      </section>
    );
  }
  return (
    <section className="front-panel front-home-panel front-farmable-panel">
      <div className="front-panel-head">
        <h2 className="section-title">{t('farmable.title')}</h2>
        {showHeaderLink && <Link prefetch={false} href="/farming" className="front-panel-link">{t('farmable.guide')}</Link>}
      </div>
      <div className="front-materials-grid">
        {materials.map((m) => (
          <div className="front-material-item" key={m.name} title={itemName(m.name)}>
            {/* Twice the box. These icons are the ringed art, so the material
                itself occupies only the middle ~two thirds of the frame -- asking
                for exactly 40px left the object rendered at about 26. */}
            <Image src={m.icon} alt={itemName(m.name)} width={80} height={80} quality={85} style={{ width: 40, height: 40 }} />
            <span>{farmLocationLabel(m)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
