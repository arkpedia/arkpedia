import { useState } from 'react';
import EventsPanel from '@/components/schedule/EventsPanel';
import SponsoredSlot from '@/components/ui/SponsoredSlot';
import GachaBannersPanel from '@/components/home/GachaBannersPanel';
import SkinsCarousel from '@/components/skins/SkinsCarousel';
import FarmableMaterialsPanel from '@/components/home/FarmableMaterialsPanel';
import type { HomePanels } from '@/lib/home/useHomePanels';
import LobbyCommunity from './LobbyCommunity';
import s from './LobbyHome.module.css';

type Props = { open: (href: string) => void; home: HomePanels };

export default function LobbyHome({ open, home }: Props) {
  const [bannerIndex, select] = useState(0);
  const { now, disclosed } = home;
  return <>
    <div className={`${s.panel} ${s.main}`} data-display="main">
      <div className={s.left}>
        <EventsPanel
          ongoing={home.ongoingEvents}
          upcoming={home.upcomingEvents}
          now={now}
          server={home.server}
          regionalEvents={home.schedule?.events}
          priorityPoster={false}
          showHeaderLink={disclosed('/schedule')}
        />
        <div className={s.shop}>
          <SponsoredSlot placement="home" className={s.products} />
        </div>
      </div>
      <div className={s.right} data-recruiting>
        <GachaBannersPanel
          banners={home.ongoingBanners}
          activeIndex={bannerIndex}
          onSelect={select}
          portraits={home.portraits}
          now={now}
          priorityPoster={false}
          showHeaderLink={disclosed('/gacha-simulator')}
        />
        <div data-swipe className={s.skins}>
          <SkinsCarousel skins={home.ongoingSkins} showHeaderLink={disclosed('/skins')} />
        </div>
      </div>
    </div>
    <LobbyCommunity open={open} home={home} />
    <div className={`${s.panel} ${s.farm}`} data-display="farming">
      <FarmableMaterialsPanel
        materials={home.farmableMaterials}
        now={now}
        canFarmEventCurrency={home.canFarmEventCurrency}
        showHeaderLink={disclosed('/farming')}
      />
    </div>
  </>;
}
