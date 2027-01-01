import { useContext } from 'react';
import { animations, qualities } from '@/lib/story/terraSettings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { STORY_TEXT } from './strings';
import type { TerraControls } from './useTerraSettings';
import { TerraSounds } from './useTerraSounds';
import styles from './StoryNav.module.css';

export function TerraSettings({ controls, toggle }: { controls: TerraControls; toggle: () => void }) {
  const t = useSiteText(STORY_TEXT);
  const sound = useContext(TerraSounds);
  const { settings, budget, device, choose, ultra, toggleUltra } = controls;
  const soundHint = sound?.reason ?? (sound?.enabled && budget.accents && !budget.meshes ? 'terra.soundIntro' : null);
  const paused = settings.animation === 'off';
  const action = t(paused ? 'terra.resume' : 'terra.pause');
  const hint = device.saver ? t('terra.saver') : device.reduced ? t('terra.reduced')
    : paused ? t('terra.still') : budget.all ? t('terra.ultraBudget')
    : device.limited && !budget.accents ? t('terra.device')
    : device.limited || device.slow ? t('terra.capped')
    : !budget.meshes ? t('terra.light')
    : settings.animation === 'auto' ? t('terra.autoBudget', { count: budget.meshes, high: device.compact ? 4 : 8 })
    : t('terra.highBudget', { count: budget.meshes });
  return <div className={styles.mapSettings}>
    <button type="button" className={`btn-bare ${styles.ultra}`} aria-label={t('terra.ultra')}
      aria-pressed={ultra} aria-describedby="terra-ultra-description" disabled={device.reduced || device.saver || device.slow}
      title={t(ultra ? 'terra.ultraReset' : 'terra.ultraDescription')} onClick={toggleUltra}>
      <strong>{t('terra.ultra')}</strong>
      <small id="terra-ultra-description">{t('terra.ultraDescription')}</small>
    </button>
    <div className={styles.settingName}>{t('terra.quality')}</div>
    <div role="radiogroup" aria-label={t('terra.quality')}>
      {qualities.map(value => <label key={value}>
        <input type="radio" name="terra-quality" value={value} checked={settings.quality === value}
          disabled={device.saver || (value === 'ultra' && device.slow)} onChange={() => choose('quality', value)} />
        <span>{t(value === 'ultra' ? 'terra.full' : `terra.${value}`)}</span>
      </label>)}
    </div>
    <div className={styles.settingName}>{t('terra.animations')}
      {!device.reduced && !device.saver && (!device.limited || budget.all || paused) &&
        <button className="btn-bare" type="button" aria-label={action} title={action} onClick={toggle}>
          <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
            <path d={paused ? 'M7 4v16l12-8z' : 'M7 5h3v14H7zM14 5h3v14h-3z'} />
          </svg>
        </button>}
    </div>
    <div role="radiogroup" aria-label={t('terra.animations')} aria-describedby="terra-animation-budget">
      {animations.map(value => <label key={value}>
        <input type="radio" name="terra-animation" value={value} checked={settings.animation === value}
          disabled={device.reduced || device.saver || (value === 'high' && device.limited) || ((value === 'high' || value === 'ultra') && device.slow)} onChange={() => choose('animation', value)} />
        <span>{t(value === 'ultra' ? 'terra.all' : `terra.${value}`)}</span>
      </label>)}
    </div>
    <p id="terra-animation-budget" role="status">{hint}</p>
    {sound && <label className={`check scrim-control ${styles.sounds}`}>
      <input type="checkbox" checked={sound.enabled} onChange={sound.toggle}
        disabled={!budget.accents && !sound.enabled}
        aria-describedby={soundHint ? 'terra-sound-status' : !budget.accents ? 'terra-animation-budget' : undefined} />
      {t('terra.sounds')}
    </label>}
    {soundHint && <div id="terra-sound-status" className={styles.soundHint} role="status">{t(soundHint)}</div>}
  </div>;
}
