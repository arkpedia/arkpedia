import { useContext, useRef } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import ActionPopover from '@/components/ui/ActionPopover';
import EventMusicSetting from '@/components/music/EventMusicSetting';
import { entranceAsset, entranceChoice, eventEntranceDefinition, type EventEntrance } from '@/lib/events/eventEntrance';
import { EventReplayContext } from '@/lib/events/eventEntranceContext';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { LobbyChoice } from '@/lib/music/pageMusic';
import { usePrivacyChoice } from '@/lib/privacy/preferences';
import { EVENT_TEXT } from './strings';
import { CHROME_TEXT } from '@/components/layout/strings';

const names = {
  '232216': 'entrance.fire', '125025': 'entrance.snow',
  '048708': 'entrance.day', '306816': 'entrance.night',
  '232232': 'entrance.black', '779461': 'entrance.red',
  '232219': 'entrance.highway', '697674': 'entrance.southern',
  '953948': 'entrance.vocal', '779452': 'entrance.instrumental',
} as const;

function Play() {
  return <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v11L13 8Z" /></svg>;
}

export default function EventIntroActions({ name, server, entrance, choices, musicId, onMusic, onReplay }: {
  name: string; server: string; entrance: EventEntrance | null; choices?: LobbyChoice[];
  musicId: string | null; onMusic: (cid: string) => void; onReplay?: () => void;
}) {
  const controls = useContext(EventReplayContext);
  const text = useSiteText(EVENT_TEXT), chrome = useSiteText(CHROME_TEXT);
  const consent = usePrivacyChoice('externalMedia');
  const trigger = useRef<HTMLSpanElement>(null);
  const definition = eventEntranceDefinition(name, server);
  if (!controls || (!definition && !choices?.length)) return null;
  const options = definition?.variants?.map((_, index) => entranceChoice(definition, index)) ?? [];
  const multi = options.length > 1;
  const paired = new Set(options.map(entry => entry.musicCid)).size > 1;
  const label = (cid: string, fallback: string) => {
    const key = names[cid as keyof typeof names];
    return key ? text(key) : fallback;
  };
  const action = definition ? text('entrance.watch') : text('entrance.music');
  const button = definition ? <><Play /><span>{action}</span></> : action;
  const play = (entry: EventEntrance) => {
    const opener = trigger.current?.querySelector('button');
    if (opener) { onReplay?.(); controls.replay(entry, opener); }
  };
  const watch = (entry: EventEntrance) => ({
    onPointerEnter: () => controls.warm(entry),
    onClick: () => play(entry),
  });
  return <span className="event-intro-actions" ref={trigger}>
    {definition && !multi && !choices?.length
      ? <button type="button" className="btn-sm event-intro-button" aria-label={action} title={action}
          {...watch(definition)} onFocus={() => controls.warm(definition)}>{button}</button>
      : <ActionPopover className="btn-sm event-intro-button" label={action} align="end" textTrigger width={282}
          trigger={<>{button}<svg width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true"><path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.5" /></svg></>}>
          <div className="event-intro-list">
            {definition && (multi ? options : [definition]).map((entry, index) => {
              const title = !multi ? action : paired && entry.musicCid ? label(entry.musicCid, text('entrance.number', { number: index + 1 }))
                : text('entrance.number', { number: index + 1 });
              return <button key={entry.folder} type="button" className="btn-bare event-intro-option"
                aria-current={multi && entrance?.folder === entry.folder ? 'true' : undefined} {...watch(entry)}>
                <ContentImg src={entranceAsset(entry, 'menu.webp')} alt="" width={84} height={47} alreadyPinned eager />
                <Play />{title}
              </button>;
            })}
            {!paired && choices?.map(choice => <button key={choice.cid} type="button" className="btn-bare site-nav-popitem"
              aria-pressed={musicId === choice.cid} onClick={() => onMusic(choice.cid)}>{label(choice.cid, choice.variant)}</button>)}
            <div className="event-intro-audio"><EventMusicSetting /></div>
            {!consent && <small className="hint">{chrome('audio.eventMusicBlocked')}</small>}
          </div>
        </ActionPopover>}
    {definition && controls.failed === definition.id && <span className="event-intro-error" role="status">{text('entrance.failed')}</span>}
  </span>;
}
