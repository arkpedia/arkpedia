import { setSetting } from '@/lib/settings/siteSettings';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CHROME_TEXT } from '@/components/layout/strings';

export default function MusicVisualizerSetting({ menu = false }: { menu?: boolean }) {
  const mode = useSiteSetting('musicVisualizer');
  const t = useSiteText(CHROME_TEXT);
  return <label className={`check${menu ? ' site-nav-popitem' : ''}`}>
    <input type="checkbox" checked={mode === 'waves'}
      onChange={event => setSetting('musicVisualizer', event.target.checked ? 'waves' : 'spectrum')} />
    {t('audio.waves')}
  </label>;
}
