import { endfieldPercent } from '@/lib/polls/endfield-results';
import { canvasFont } from '@/lib/ui/canvasFont';
import type {PollBanner,PullPollResults} from '@/lib/polls/pull-poll';
import {pollPercent,resultChoices,type PollResultChoice} from '@/lib/polls/pull-poll-share';

/** The words the result images draw, in the reader's language (POLLS_TEXT `image.*`, `choice.*`). */
export interface ResultImageWords {
  answers:(count:number)=>string; choice:(choice:PollResultChoice)=>string; operator:(name:string)=>string;
  wantCopy:string; noAnswers:string; title:string; results:string;
}

/** Each answered banner's share of every answer, and each featured operator's share wanting a
 *  copy (`value` null where nobody answered for them). */
export function resultImageRows(banners:PollBanner[],results:PullPollResults,detailed:boolean,includeOffBanner:boolean){
  const rows=new Map(results.banners.map(row=>[row.id,row]));
  return banners.flatMap(banner=>{
    const row=rows.get(banner.id);
    if(!row?.answers)return [];
    const percent=banner.artwork ? endfieldPercent : pollPercent;
    const split=resultChoices(row).map(({choice,count})=>({
      choice,fraction:count/row.answers,value:percent(count,row.answers)+'%',
    }));
    const operators=detailed?banner.operators.filter(name=>includeOffBanner||!banner.returningOperators?.includes(name)).map(name=>{
      const op=results.operators.find(entry=>entry.banner===banner.id&&entry.name===name);
      return {name,value:op?.answers?pollPercent(op.want,op.answers)+'%':null};
    }):[];
    return [{banner,answers:row.answers,split,operators}];
  });
}

type ImageRow=ReturnType<typeof resultImageRows>[number];
type DrawPortrait=(name:string,x:number,y:number,size:number)=>void;
type ResultColors=Record<PollResultChoice,string>&{text:string;dim:string};
export const resultPanelHeight=(row:ImageRow)=>200+(row.operators.length?45+row.operators.length*57:0);

export function drawResultPanel(c:CanvasRenderingContext2D,row:ImageRow,title:string,top:number,height:number,
  colors:ResultColors,label:(value:string,x:number,y:number,font:string,color:string,width?:number)=>void,drawPortrait:DrawPortrait,words:ResultImageWords){
  const x=626,width=548;
  const y=top+(height-resultPanelHeight(row))/2;
  label(title,x,y+44,'700 36px Rajdhani',colors.text,width);
  label(words.answers(row.answers),x,y+75,canvasFont('mono', 400, 21),colors.dim);
  let barX=x;
  row.split.forEach(({choice,value,fraction},i)=>{
    const slot=x+i*width/row.split.length;
    label(words.choice(choice),slot,y+126,'600 26px Rajdhani',colors[choice]);
    label(value,slot,y+164,'700 38px Rajdhani',colors.text);
    c.fillStyle=colors[choice];c.fillRect(barX,y+180,width*fraction,10);barX+=width*fraction;
  });
  if(!row.operators.length)return;
  label(words.wantCopy,x,y+229,'600 24px Rajdhani',colors.dim);
  row.operators.forEach(({name,value},i)=>{
    const baseline=y+278+i*57;
    drawPortrait(name,x,baseline-34,46);
    label(words.operator(name),x+58,baseline,'600 28px Rajdhani',colors.text,width-58-(value===null?161:88));
    c.save();c.textAlign='right';label(value??words.noAnswers,x+width,baseline,canvasFont('mono', 400, 24),value===null?colors.dim:colors.pull);c.restore();
  });
}

/** Keep type at feed size, splitting a long operator list across successive cards. */
export function socialResultCards(rows:ImageRow[]){
  return rows.flatMap(row=>Array.from({length:Math.max(1,Math.ceil(row.operators.length/4))},(_,index)=>({
    ...row,operators:row.operators.slice(index*4,index*4+4),
  })));
}

export function drawSocialResult(c:CanvasRenderingContext2D,row:ImageRow,title:string,art:HTMLImageElement|undefined,
  position:string,colors:ResultColors&{bg:string;panel:string},drawPortrait:DrawPortrait,words:ResultImageWords){
  const side=1080,inset=50,usable=side-inset*2;
  function text(value:string,x:number,y:number,size:number,color:string,mono=false,maxWidth=usable){
    c.font=mono?canvasFont('mono', 500, size):`700 ${size}px Rajdhani`;
    c.fillStyle=color;c.fillText(value,x,y,maxWidth);
  }
  c.fillStyle=colors.bg;c.fillRect(0,0,side,side);
  text(words.title,inset,82,66,colors.text);
  c.save();c.textAlign='right';text(words.results,side-inset,76,31,colors.pull,true);c.restore();
  const artTop=111,artHeight=row.operators.length?Math.min(319,442-row.operators.length*54):470;
  c.fillStyle=colors.panel;c.fillRect(0,artTop,side,artHeight);
  if(art){
    const scale=Math.min(side/art.naturalWidth,artHeight/art.naturalHeight);
    const w=art.naturalWidth*scale,h=art.naturalHeight*scale;
    c.drawImage(art,(side-w)/2,artTop+(artHeight-h)/2,w,h);
  }else{
    text(title,inset,artTop+artHeight/2+20,62,colors.text);
  }
  const y=artTop+artHeight;
  text(title,inset,y+73,64,colors.text);
  text(words.answers(row.answers),inset,y+119,36,colors.dim,true);
  let barX=inset;
  row.split.forEach(({choice,value,fraction},index)=>{
    const x=inset+index*usable/row.split.length;
    text(words.choice(choice),x,y+189,44,colors[choice]);
    text(value,x,y+277,90,colors.text);
    c.fillStyle=colors[choice];c.fillRect(barX,y+301,usable*fraction,18);barX+=usable*fraction;
  });
  if(row.operators.length){
    text(words.wantCopy,inset,y+375,38,colors.dim);
    row.operators.forEach(({name,value},i)=>{
      const baseline=y+435+i*68;
      drawPortrait(name,inset,baseline-45,58);
      text(words.operator(name),inset+74,baseline,40,colors.text,false,usable-322);
      c.save();c.textAlign='right';text(value??words.noAnswers,side-inset,baseline,34,colors.text,true);c.restore();
    });
  }
  text(row.banner.artwork?'arkpedia.net/polls/endfield-pull-or-skip':'arkpedia.net/polls/pull-or-skip',inset,1043,30,colors.dim,true);
  c.save();c.textAlign='right';text(position,side-inset,1043,30,colors.dim,true);c.restore();
}
