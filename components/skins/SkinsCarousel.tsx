import { useState } from 'react';
import Link from 'next/link';
import { Skin } from '@/lib/skins/skinTypes';
import SkinDetailDialog from './SkinDetailDialog';
import SkinShelf from './SkinShelf';

export default function SkinsCarousel({ skins, showHeaderLink = true }: { skins: Skin[]; showHeaderLink?: boolean }) {
  const [active, setActive] = useState<Skin | null>(null);
  return (
    <section className="front-panel front-home-panel front-skins-panel">
      {skins.length ? (
        <SkinShelf
          skins={skins}
          label="Skins on sale"
          actions={showHeaderLink ? <Link prefetch={false} href="/skins" className="front-panel-link">All outfits</Link> : undefined}
          active={!active}
          onOpen={setActive}
        />
      ) : <>
        <div className="front-panel-head">
          <h2 className="section-title">Skins</h2>
          {showHeaderLink && <Link prefetch={false} href="/skins" className="front-panel-link">All outfits</Link>}
        </div>
        <p className="hint">No ongoing skins right now.</p>
      </>}

      {active && (() => {
        const idx = skins.findIndex((s) => s.name === active.name && s.model === active.model);
        const canCycle = idx >= 0 && skins.length > 1;
        return <SkinDetailDialog skin={active} onClose={() => setActive(null)}
          onPrev={canCycle ? () => setActive(skins[(idx - 1 + skins.length) % skins.length]) : undefined}
          onNext={canCycle ? () => setActive(skins[(idx + 1) % skins.length]) : undefined}
          positionLabel={canCycle ? `${idx + 1} / ${skins.length}` : undefined}
          footer={<Link prefetch={false} href={`/skins?skin=${encodeURIComponent(active.name)}`}>View in outfit gallery</Link>} />;
      })()}

    </section>
  );
}
