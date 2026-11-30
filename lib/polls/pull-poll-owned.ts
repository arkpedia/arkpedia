import {bannerChoice,type Ballot,type OwnedPotentials,type PollBanner,type Want} from './pull-poll';

function skippedFeaturedOperators(banner:PollBanner,choices:Record<string,Want>|undefined):string[]{
  if(banner.artwork||bannerChoice(choices,banner)!=='skip')return [];
  return banner.operators.filter(name=>!banner.returningOperators?.includes(name));
}

export function ownedSkipIds(banners:readonly PollBanner[],ballot:Ballot,owned:OwnedPotentials,savedIds:readonly string[]=[]):string[]{
  return banners.filter(banner=>{
    const featured=skippedFeaturedOperators(banner,ballot[banner.id]);
    return featured.length>0&&(savedIds.includes(banner.id)||featured.every(name=>(owned[name]??0)>0));
  }).map(banner=>banner.id).sort();
}

/** Account imports are local. Store the voter-reported banner outcome and take its lineup from the catalogue. */
export function parseOwnedSkips(value:unknown,banners:readonly PollBanner[],ballot:Ballot):Record<string,string[]>{
  if(value===undefined)return {};
  if(!Array.isArray(value)||value.length>200||value.some(id=>typeof id!=='string'))throw Error('Invalid owned banner choices.');
  const catalogue=new Map(banners.map(banner=>[banner.id,banner]));
  return Object.fromEntries([...new Set<string>(value)].sort().map(id=>{
    const banner=catalogue.get(id);
    const operators=banner?skippedFeaturedOperators(banner,ballot[id]):[];
    if(!operators.length)throw Error('Only skipped banners with a featured lineup can be marked Owned.');
    return [id,operators];
  }));
}
