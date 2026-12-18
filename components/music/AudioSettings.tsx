import { useEditionHref } from '@/lib/edition/pageEdition';
import MusicVisualizerSetting from '@/components/music/MusicVisualizerSetting';
import { usePrivacyChoice } from '@/lib/privacy/preferences';
import Link from 'next/link';
import { setSetting } from '@/lib/settings/siteSettings';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import AutoplayMusicChoice from './AutoplayMusicChoice';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_TEXT } from '@/components/music/strings';
export default function AudioSettings(){
  const link = useEditionHref();
  const text = useSiteText(MUSIC_TEXT);
  const media=usePrivacyChoice('externalMedia');
  const events=useSiteSetting('eventMusic');
  return <div className="reading-copy">
    <MusicVisualizerSetting />
    <AutoplayMusicChoice kind="event" checked={events} onChange={value=>setSetting('eventMusic',value)} disabled={!media} />
    <p role="status">{withSlots(text(media ? 'setting.mediaAllowed' : 'setting.mediaRequired', { link: slot('link') }), { link: <Link href={link('/cookies')}>{text('setting.manageMedia')}</Link> })}</p>
  </div>;
}
