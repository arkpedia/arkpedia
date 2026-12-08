import { useState } from 'react';
import Link from 'next/link';
import { Skin } from '@/lib/skins/skinTypes';
import SkinDetailDialog from './SkinDetailDialog';
import SkinShelf from './SkinShelf';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from '@/components/home/strings';

export default function SkinsCarousel({ skins }: { skins: Skin[] }) {
  const t = useSiteText(HOME_TEXT);
  const [active, setActive] = useState<Skin | null>(null);
  return (
    <section className="front-panel front-home-panel front-skins-panel">
      {skins.length ? (
        <SkinShelf skins={skins} label={t('skins.onSale')} active={!active} onOpen={setActive} />
      ) : <>
        <h2 className="section-title">{t('skins.title')}</h2>
        <p className="hint">{t('skins.none')}</p>
      </>}

      {active && (() => {
        const idx = skins.findIndex((s) => s.name === active.name && s.model === active.model);
        const canCycle = idx >= 0 && skins.length > 1;
        return <SkinDetailDialog skin={active} onClose={() => setActive(null)}
          onPrev={canCycle ? () => setActive(skins[(idx - 1 + skins.length) % skins.length]) : undefined}
          onNext={canCycle ? () => setActive(skins[(idx + 1) % skins.length]) : undefined}
          positionLabel={canCycle ? `${idx + 1} / ${skins.length}` : undefined}
          footer={<Link prefetch={false} href={`/skins?skin=${encodeURIComponent(active.name)}`}>{t('skins.gallery')}</Link>} />;
      })()}

    </section>
  );
}
