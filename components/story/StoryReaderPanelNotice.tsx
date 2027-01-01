import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import ImportDialog from '@/components/account/ImportDialog';
import { SequencePicker } from './StoryReaderPanelSequence';
import player from './StoryReaderPanelVideo.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nativeScriptUrl, type StoryEpisode, type StoryLine } from '@/lib/story/nativeStory';
import { prologueGuide } from '@/lib/story/storyGuide';
import { STORY_TEXT } from './strings';
import styles from './StoryReader.module.css';
import { Tool } from './StoryReaderTools';

const GuideTranscript = dynamic(() => import('./StoryGuideTranscript'));

/** Game-only actions stay on the original reading position. A script's
 * logical video path is never a playable URL or a navigation target. */
export function StoryReaderPanelNotice({ line, last, section, next, handoff, revision, library, finish, compact }: {
  compact:boolean;
  line:StoryLine; last:boolean; section:StoryEpisode; revision:string;
  next?:StoryEpisode; handoff?:'tutorial' | 'home';
  library:string; finish:()=>void;
}) {
  const t = useSiteText(STORY_TEXT);
  const [open, setOpen] = useState(false);
  const [guide, showGuide] = useState(false);
  const cues = [...(line.cues ?? []), ...(last ? line.endCues ?? [] : [])];
  const art = cues.flatMap(cue => cue.kind === 'panel' && cue.animeKv ? [cue.animeKv] : []).at(-1);
  const triggers = cues
    .flatMap(cue => cue.kind === 'panel' && cue.trigger && cue.trigger !== 'video' ? [cue.trigger] : []);
  const trigger = triggers.includes('tutorial') && triggers.includes('battle') ? 'battleTutorial' :
    triggers.at(0) ?? (compact && art ? 'art' : undefined);
  if (!trigger) return null;
  const detail = trigger === 'home' || trigger === 'art' ? trigger : 'battle';
  const when = section.tag === 'before' ? t('chapter.beforeFull') : section.tag === 'after' ? t('chapter.afterFull') : '';
  const stage = [section.code, section.title, when].filter(Boolean).join(' · ');
  const destination = next && [next.code, next.title].filter(Boolean).join(' · ');
  const available = last && handoff === 'tutorial' && prologueGuide(revision, section, next, line);
  return <div className={compact ? undefined : styles.trigger}>
    {process.env.NODE_ENV === 'development' && compact ? <Tool icon="scene" label={t('reader.trigger.art')} onClick={() => setOpen(true)} /> :
    <button type="button" className="btn-bare" aria-expanded={open} onClick={() => setOpen(!open)}
      title={t('reader.trigger.details')}>
      <span data-story-trigger={trigger}>{t(`reader.trigger.${trigger}`)}</span>
      <span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>}
    {open && <ImportDialog title={t(`reader.trigger.${trigger}`)} onClose={() => { setOpen(false); showGuide(false); }}>
    <div className={player.body}>
      <strong>{stage}</strong>
      {detail === 'art' ? process.env.NODE_ENV === 'development' && art && <SequencePicker art={art} close={() => setOpen(false)} /> :
        <p>{t(`reader.trigger.${handoff ?? detail}Detail`)}</p>}
      {handoff === 'tutorial' && destination && <p>{t('reader.trigger.resumes', { stage:destination })}</p>}
      {last && (detail === 'battle' || handoff === 'home' && destination) && <button type="button" className="ghost btn-sm"
        onClick={() => { setOpen(false); finish(); }}>{handoff === 'home' && destination
          ? t('reader.trigger.continue', { stage:destination }) : t('reader.trigger.aftermath')}</button>}
      {detail === 'home' && <Link href={library}>{t('reader.trigger.library')}</Link>}
      {available && <button type="button" className="ghost btn-sm" aria-expanded={guide}
        onClick={() => showGuide(!guide)}>{t(guide ? 'guide.hide' : 'guide.show')}</button>}
      {available && guide && <GuideTranscript />}
      <a target="_blank" rel="noopener noreferrer" href={nativeScriptUrl(revision, section.path)}>{t('reader.source')}</a>
    </div></ImportDialog>}
  </div>;
}
