import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import Image from '@/components/content/ContentImage';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import { getSkillIconPath } from '@/lib/operators/operatorIconPaths';
import type { CommunityStats } from '@/lib/community/model';
import styles from './Community.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMUNITY_TEXT } from './strings';

/** `id` is the segment's English name, kept for `data-community-metric`; `label` is what is read. */
type Segment = { id:string; label:string; icon?:ReactNode; count:number|undefined; color?:string };
const colors=['var(--text-faint)','color-mix(in srgb, var(--teal) 45%, var(--panel))','color-mix(in srgb, var(--teal) 72%, var(--panel))','var(--teal)'];
const emptyColor='color-mix(in srgb, var(--text-faint) 40%, var(--panel))';
const remainder=(total:number|undefined,counts:(number|undefined)[])=>total===undefined||counts.some(count=>count===undefined)?undefined:Math.max(0,total-counts.reduce<number>((sum,count)=>sum+(count??0),0));
const percent=(count:number|undefined,total:number|undefined)=>count===undefined||!total?'—':`${(100*count/total).toFixed(1)}%`;
function Legend({items}:{items:{id:string;label:string;icon:ReactNode;color?:string}[]}){
  return <div className={styles.barLegend}>{items.map((item,i)=><span key={item.id} title={item.label}>
    <span className={styles.swatch} style={{background:item.color??colors[4-items.length+i]}} aria-hidden="true"/>
    <span className="visually-hidden">{item.label}</span><span aria-hidden="true">{item.icon}</span>
  </span>)}</div>;
}
function Distribution({label,name,segments,total,summary,summaryLabel}:{label:ReactNode;name:string;segments:Segment[];total:number|undefined;summary?:number;summaryLabel:string}){
  const {open,setOpen,close,buttonRef,menuRef,menuStyle}=useAnchoredPopover(300);
  const id=useId(),pinned=useRef(false),pointerType=useRef('');
  const [active,setActive]=useState<number|null>(null);
  const text=useSiteText(COMMUNITY_TEXT);
  useEffect(()=>{if(!open)pinned.current=false;},[open]);
  return <div className={styles.distribution}>
    <div className={styles.rowLabel}>{label}</div>
    <button type="button" ref={buttonRef} className={`btn-bare ${styles.barTrigger}`} aria-label={text('bars.percentages',{name})} aria-expanded={open} aria-controls={open?id:undefined}
      onPointerDown={event=>{pointerType.current=event.pointerType;}}
      onFocus={event=>{if(event.currentTarget.matches(':focus-visible')){setActive(null);setOpen(true);}}} onBlur={event=>{if(!menuRef.current?.contains(event.relatedTarget)){pinned.current=false;close();}}}
      onClick={event=>{if(event.detail>0&&pointerType.current==='mouse')return;if(pinned.current){pinned.current=false;close();}else{pinned.current=true;setOpen(true);}}}>
      <span className={styles.bar} onPointerEnter={event=>{if(event.pointerType==='mouse'){pinned.current=false;setOpen(true);}}}
        onPointerLeave={event=>{setActive(null);if(event.pointerType==='mouse'){pinned.current=false;close();}}}>
        {segments.map((segment,i)=>(segment.count??0)>0&&<span key={segment.id} onPointerEnter={()=>setActive(i)} style={{width:`${total?segment.count!/total*100:0}%`,background:segment.color??colors[4-segments.length+i]}}/>)}
      </span>
    </button>
    <div className={styles.barValue}><strong>{percent(summary,total)}</strong><span>{summaryLabel}</span></div>
    {open&&createPortal(<div id={id} ref={menuRef} className="action-popover" role="region" aria-label={text('bars.percentages',{name})} style={{...menuStyle,position:'fixed'}}>
      <strong>{name}</strong>
      <dl className={styles.barDetails}>{segments.map((segment,i)=><div key={segment.id} data-community-metric={segment.id} className={active===i?styles.activeSegment:undefined}>
        <dt title={segment.label}><span className={styles.swatch} style={{background:segment.color??colors[4-segments.length+i]}} aria-hidden="true"/><span aria-hidden="true">{segment.icon}</span><span className="visually-hidden">{segment.label}</span></dt>
        <dd>{percent(segment.count,total)} <span>{segment.count===undefined?text('bars.unknownOf',{total:total??0}):text('bars.of',{count:segment.count,total:total??0})}</span></dd>
      </div>)}</dl>
    </div>,document.body)}
  </div>;
}
export default function OperatorStatsBars({data,operator,skillNames,skillIcons,skills,maxElite,modules}:{data:CommunityStats;operator:string;skillNames:(string|null|undefined)[];skillIcons?:(string|null|undefined)[];skills:number;maxElite:number;modules:{index:number;label:string}[]}){
  const promotion=[Math.max(0,(data.builds??0)-(data.e1??0)-(data.e2??0)),data.e1,data.e2];
  const text=useSiteText(COMMUNITY_TEXT);
  const skill=(i:number)=>text('bars.skill',{number:i+1});
  return <div className={styles.charts}>
    <div className={styles.distribution} data-community-metric="Owned">
      <div className={styles.rowLabel}>{text('stats.owned')}</div>
      <div className={styles.bar} role="img" aria-label={text('bars.ownedOf',{owned:String(data.owned),contributors:data.contributors})}><span style={{width:`${data.contributors?(data.owned??0)/data.contributors*100:0}%`,background:'var(--teal)'}}/></div>
      <strong className={styles.barValue}>{percent(data.owned??undefined,data.contributors)}</strong>
      <span className={styles.barCaption}>{text('bars.ownedCaption',{owned:data.owned??'',contributors:data.contributors})}</span>
    </div>
    <section className={styles.chartSection} aria-label={text('bars.promotionSection')}>
      <div className={styles.chartHeading}><h3 className="entity-title entity-title-sm">{text('bars.promotion')}</h3><span>{text('bars.promotionOf',{count:data.builds??0})}</span></div>
      <Distribution label={text('bars.highest')} name={text('bars.promotion')} segments={promotion.slice(0,maxElite+1).map((count,i)=>({id:`E${i}`,label:text('bars.eliteShort',{level:i}),count,icon:<OperatorGameIcon essential={`Elite ${i}`} label={text('bars.elite',{level:i})} size={24}/>}))} total={data.builds} summary={promotion[maxElite]??0} summaryLabel={text('bars.eliteShort',{level:maxElite})}/>
      <Legend items={Array.from({length:maxElite+1},(_,i)=>i).map(i=>({id:`Elite ${i}`,label:text('bars.elite',{level:i}),icon:<OperatorGameIcon essential={`Elite ${i}`} label={text('bars.elite',{level:i})} size={24}/>}))}/>
    </section>
    {maxElite>=2&&skills>0&&<section className={styles.chartSection} aria-label={text('bars.masterySection')}>
      <div className={styles.chartHeading}><h3 className="entity-title entity-title-sm">{text('bars.mastery')}</h3><span>{text('bars.masteryOf',{count:data.masteryOwners??0})}</span></div>
      {Array.from({length:Math.min(skills,3)},(_,i)=>{
        const path=skillIcons?.[i] || getSkillIconPath(operator,skillNames[i]);
        const ranks=data.skillRanks?.[i];
        const counts=ranks?.slice(1,4)??[undefined,undefined,data.skills?.[i]];
        return <Distribution key={i} name={skill(i)} label={<><span title={skillNames[i]??skill(i)}>{path&&<Image src={path} alt={skillNames[i]??skill(i)} width={36} height={36}/>}</span><span>{skill(i)}</span></>} segments={[...counts.map((count,rank)=>({id:`Skill ${i+1} M${rank+1}`,label:text('bars.skillRank',{number:i+1,rank:rank+1}),count,color:colors[rank+1],icon:<OperatorGameIcon essential={`M${rank+1}`} label={text('bars.rank',{rank:rank+1})} color size={24}/> })),{id:`Skill ${i+1} No masteries`,label:text('bars.skillNone',{number:i+1}),count:remainder(data.masteryOwners,counts),color:emptyColor,icon:<span>{text('bars.noMasteries')}</span>}]} total={data.masteryOwners} summary={counts[2]} summaryLabel={text('bars.rank',{rank:3})}/>;
      })}
      <Legend items={[...[1,2,3].map(rank=>({id:`M${rank}`,label:text('bars.rank',{rank}),color:colors[rank],icon:<OperatorGameIcon essential={`M${rank}`} label={text('bars.rank',{rank})} color size={24}/> })),{id:'No masteries',label:text('bars.noMasteries'),color:emptyColor,icon:<span>{text('bars.noMasteries')}</span>}]}/>
    </section>}
    {modules.length>0&&<section className={styles.chartSection} aria-label={text('bars.moduleSection')}>
      <div className={styles.chartHeading}><h3 className="entity-title entity-title-sm">{text('bars.modules')}</h3><span>{text('bars.moduleOf',{count:data.moduleOwners??0})}</span></div>
      {modules.map(module=>{
        const levels=data.modules?.[module.index];
        return <Distribution key={module.index} name={module.label} label={module.label} segments={[...[1,2,3].map((stage,i)=>({id:`${module.label} Level ${stage}`,label:text('bars.moduleLevel',{module:module.label,level:stage}),count:levels?.[i],color:colors[stage],icon:<span>{text('bars.lv',{level:stage})}</span>})),{id:`${module.label} No module`,label:text('bars.moduleNone',{module:module.label}),count:remainder(data.moduleOwners,levels??[undefined]),color:emptyColor,icon:<span>{text('bars.noModule')}</span>}]} total={data.moduleOwners} summary={levels?.[2]} summaryLabel={text('bars.lv',{level:3})}/>;
      })}
      <Legend items={[...[1,2,3].map(stage=>({id:`Level ${stage}`,label:text('bars.level',{level:stage}),color:colors[stage],icon:<span>{text('bars.lv',{level:stage})}</span>})),{id:'No module',label:text('bars.noModule'),color:emptyColor,icon:<span>{text('bars.noModule')}</span>}]}/>
    </section>}
  </div>;
}
