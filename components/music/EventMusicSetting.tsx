import { setSetting } from '@/lib/settings/siteSettings';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { usePrivacyChoice } from '@/lib/privacy/preferences';
import { usePagePlayback } from '@/lib/music/pageAudioPlayback';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CHROME_TEXT } from '@/components/layout/strings';

export default function EventMusicSetting() {
  const enabled = useSiteSetting('eventMusic'), consent = usePrivacyChoice('externalMedia');
  const playback = usePagePlayback();
  const t = useSiteText(CHROME_TEXT);
  return <>
    <label className="check site-nav-popitem" title={consent ? t('audio.eventMusicHelp') : t('audio.eventMusicBlocked')}>
      <input type="checkbox" checked={enabled} disabled={!consent} onChange={event => setSetting('eventMusic', event.target.checked)} />{t('audio.eventMusic')}
    </label>
    {consent && playback?.needsPlay && <button type="button" className="btn-bare site-nav-popitem" onClick={playback.play}>{t('audio.playEventMusic')}</button>}
  </>;
}
