import InfoPopover from '@/components/ui/InfoPopover';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';
export default function AutoplayMusicChoice({checked,onChange,disabled=false}:{kind:'event';checked:boolean;onChange:(value:boolean)=>void;disabled?:boolean}){
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  return <div className="account-shortcuts media-autoplay-choice">
    <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={event=>onChange(event.target.checked)} />{text('setting.eventMusic')}</label>
    <InfoPopover label={text('setting.eventMusic.how')}>
      <p>{text('setting.eventMusic.about1')}</p>
      <p>{text('setting.eventMusic.about2')}</p>
      <p>{text('setting.eventMusic.about3')}</p>
    </InfoPopover>
  </div>;
}
