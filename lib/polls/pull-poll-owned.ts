import {bannerChoice,type Ballot,type OwnedPotentials,type PollBanner,type Want} from './pull-poll';

export type OwnedOperatorChoices=Record<string,string[]>;
type StoredOwnership=Record<string,string[]|{operators:string[];bannerOwned:boolean}>;

export function skippedOperators(banner:PollBanner,choices:Record<string,Want>|undefined):string[]{
  return banner.artwork?[]:banner.operators.filter(name=>choices?.[name]===0);
}

/** Returning limiteds have their own answers, but never determine ownership of a whole banner. */
export function skippedFeaturedOperators(banner:PollBanner,choices:Record<string,Want>|undefined):string[]{
  if(banner.artwork||bannerChoice(choices,banner)!=='skip')return [];
  return skippedOperators(banner,choices).filter(name=>!banner.returningOperators?.includes(name));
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

export function selectedOwnedOperators(banners:readonly PollBanner[],ballot:Ballot,roster:OwnedPotentials,saved:OwnedOperatorChoices):OwnedOperatorChoices{
  return Object.fromEntries(banners.flatMap(banner=>{
    const names=skippedOperators(banner,ballot[banner.id]).filter(name=>(roster[name]??0)>0||saved[banner.id]?.includes(name));
    return names.length?[[banner.id,names]]:[];
  }));
}

export function ownedBannerIds(banners:readonly PollBanner[],ballot:Ballot,operators:OwnedOperatorChoices):string[]{
  return banners.filter(banner=>{
    const featured=skippedFeaturedOperators(banner,ballot[banner.id]);
    return featured.length>0&&featured.every(name=>operators[banner.id]?.includes(name));
  }).map(banner=>banner.id).sort();
}

export function parseOperatorOwnership(value:unknown,banners:readonly PollBanner[],ballot:Ballot):StoredOwnership{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>200)throw Error('Invalid owned operator choices.');
  const catalogue=new Map(banners.map(banner=>[banner.id,banner]));
  return Object.fromEntries(Object.entries(value).flatMap(([id,raw])=>{
    const banner=catalogue.get(id);
    const eligible=banner?skippedOperators(banner,ballot[id]):[];
    if(!banner||!Array.isArray(raw)||raw.length>eligible.length||raw.some(name=>typeof name!=='string'||!eligible.includes(name)))throw Error('Only skipped operators can be marked Owned.');
    const operators=eligible.filter(name=>raw.includes(name));
    return operators.length?[[id,{operators,bannerOwned:ownedBannerIds([banner],ballot,{[id]:operators}).length>0}]]:[];
  }));
}

export function unpackOwnership(stored:StoredOwnership):{ownedBanners:string[];ownedOperators:OwnedOperatorChoices}{
  const entries=Object.entries(stored);
  return {
    ownedBanners:entries.filter(([,value])=>Array.isArray(value)||value.bannerOwned).map(([id])=>id).sort(),
    ownedOperators:Object.fromEntries(entries.map(([id,value])=>[id,Array.isArray(value)?value:value.operators])),
  };
}
