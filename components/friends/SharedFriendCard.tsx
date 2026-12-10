import type { ReactNode } from 'react';
import FriendCard, { FriendSupports } from './FriendCard';
import { avatarSources, profileArtPath } from '@/lib/account/portraits';
import type { FriendOperator } from '@/lib/account/friendCatalogue';
import { playerSupportUnits } from '@/lib/community/supportUnits';
import type { SharedFriendSummary } from '@/lib/friends/sharedProfile';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';
import { FRIENDS_TEXT } from './strings';

export default function SharedFriendCard({summary,map,operators,actions,onOpen}:{summary:SharedFriendSummary;map:GameAccountMap;operators:FriendOperator[];actions:ReactNode;onOpen:()=>void}) {
  const text=useSiteText(FRIENDS_TEXT),common=useSiteText(COMMON_TEXT);
  const row=summary.player,appearance=row.appearance,card=appearance?.nameCard??'nc_rhodes_default',variants=map.nameCardVariants?.[card];
  const strip=`${card}-strip${variants?`-${Math.min(appearance?.nameCardVariant??0,variants-1)}`:''}`;
  const server=common(`server.${row.server}`),level=appearance?.level,slots=summary.supportsShared?row.slots??0:null;
  const place=level?(slots===null?text('card.level',{server,level}):text('card.levelSlots',{server,level,count:slots})):slots===null?server:text('card.slots',{server,count:slots});
  return <FriendCard name={row.friendTag} avatar={avatarSources(appearance??{},map.chars,new Map())[0]} background={profileArtPath('profile-namecards',strip)}
    onProfile={onOpen} profileLabel={text('card.viewShared',{name:row.friendTag})}
    metadata={<><span className="hint">{place}</span><span className="hint">{text(summary.collectionShared?'card.collection':summary.supportsShared?'card.supports':'card.basic',{date:new Date(row.importedAt).toLocaleDateString()})}</span></>}
    supports={summary.supportsShared?<FriendSupports units={playerSupportUnits(row,operators)} map={map} />:undefined} actions={actions} />;
}
