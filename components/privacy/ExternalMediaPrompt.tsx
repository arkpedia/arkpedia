import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import ImportDialog from '@/components/account/ImportDialog';
import XButton from '@/components/ui/XButton';
import AutoplayMusicChoice from '@/components/music/AutoplayMusicChoice';
import { setSetting } from '@/lib/settings/siteSettings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PRIVACY_PROMPT_TEXT } from './promptStrings';
import { MEDIA_REQUEST, readPrivacy, readAnalyticsDecision, savePrivacy, useMediaDecision, dismissMediaPrompt, type MediaRequest } from '@/lib/privacy/preferences';
export default function ExternalMediaPrompt({ youtubeOnly = false }: { youtubeOnly?: boolean }) {
  const {pathname}=useRouter(),decided=useMediaDecision(),text=useSiteText(PRIVACY_PROMPT_TEXT);
  const [request,setRequest]=useState<MediaRequest|null>(null),[events,setEvents]=useState(false),[error,setError]=useState(false);
  useEffect(()=>{
    const open=(event:Event)=>{setError(false);setRequest((event as CustomEvent<MediaRequest>).detail);};
    window.addEventListener(MEDIA_REQUEST,open);return()=>window.removeEventListener(MEDIA_REQUEST,open);
  },[]);
  if(!request&&(youtubeOnly||decided||pathname==='/cookies'))return null;
  const choose=(allow:boolean)=>{
    try {
      savePrivacy({...readPrivacy(),externalMedia:allow},readAnalyticsDecision(),true);
      if(!youtubeOnly)setSetting('eventMusic',allow&&events);
    }catch{
      if(allow){setError(true);return;}
      dismissMediaPrompt();
    }
    setRequest(null);if(allow)request?.allow();else request?.cancel?.();
  };
  const content=<>
    <p>{youtubeOnly ? text('media.youTubeOnly') : request?.provider ? text('media.bodyProvider', { provider: request.provider }) : text('media.body')}</p>
    {!youtubeOnly&&<AutoplayMusicChoice kind="event" checked={events} onChange={setEvents} />}
    <div className="statistics-prompt-actions"><button type="button" className="ghost btn-sm" onClick={()=>choose(true)}>{request ? text('media.allowExternal') : text('media.allowMusic')}</button><button type="button" className="ghost btn-sm" onClick={()=>choose(false)}>{text('prompt.noThanks')}</button></div>
    {!youtubeOnly&&<Link prefetch={false} href="/cookies" onClick={()=>{request?.cancel?.();setRequest(null);}}>{text('prompt.choices')}</Link>}
    {error&&<p role="alert">{text('media.saveFailed')}</p>}
  </>;
  if(request)return <ImportDialog title={text('media.dialogTitle')} onClose={()=>choose(false)}><div className="reading-copy">{content}</div></ImportDialog>;
  return <section className="statistics-prompt media-choice-prompt panel reading-copy" role="region" aria-label={text('media.region')}>
    <div className="statistics-prompt-heading"><h2 className="entity-title entity-title-sm">{text('media.title')}</h2><XButton label={text('media.close')} onClick={()=>choose(false)} /></div>
    {content}
  </section>;
}
