import SegmentedControl from '@/components/ui/SegmentedControl';
import styles from './StagePlaybackBar.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { STAGES_TEXT } from './strings';

export interface TimelineMarker {
  at: number;
  kind: 'normal' | 'elite' | 'boss';
  label: string;
}

function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export default function StagePlaybackBar({
  duration,
  time,
  playing,
  rate,
  markers,
  hit,
  onTogglePlay,
  onScrub,
  onRate,
}: {
  duration: number;
  time: number;
  playing: boolean;
  rate: number;
  markers: readonly TimelineMarker[];
  /** The boss tick to flash, at its marker's time, while a boss arrives in play (motion.css, U7). */
  hit?: { at: number; turn: 'a' | 'b' } | null;
  onTogglePlay: () => void;
  onScrub: (next: number) => void;
  onRate: (next: number) => void;
}) {
  const t = useSiteText(STAGES_TEXT);
  const max = Math.max(1, Math.ceil(duration));
  const nextWave = markers.find((marker) => marker.at > time + 0.05) ?? null;

  return (
    <div className={`stage-playback ${styles.bar}`}>
      <div className={styles.transport}>
        <button type="button" className="ghost btn-sm" onClick={onTogglePlay}>
          {playing ? t('playback.pause') : t('playback.play')}
        </button>
        <button
          type="button"
          className="ghost btn-sm"
          aria-label={t('playback.back')}
          disabled={time <= 0}
          onClick={() => onScrub(Math.max(0, Math.round((time - 5) * 2) / 2))}
        >
          −5s
        </button>
        <button
          type="button"
          className="ghost btn-sm"
          aria-label={t('playback.forward')}
          disabled={time >= duration}
          onClick={() => onScrub(Math.min(duration, Math.round((time + 5) * 2) / 2))}
        >
          +5s
        </button>
        <button
          type="button"
          className="ghost btn-sm"
          disabled={!nextWave}
          title={nextWave ? t('playback.jumpTo', { time: formatClock(nextWave.at), enemy: nextWave.label }) : t('playback.noWaves')}
          onClick={() => { if (nextWave) onScrub(nextWave.at); }}
        >
          {t('playback.nextWave')}
        </button>
      </div>

      <div className={styles.trackWrap}>
        <div className={styles.waveTicks} aria-hidden="true">
          {markers.map((marker) => {
            const pct = Math.min(100, Math.max(0, (marker.at / max) * 100));
            return (
              <span
                key={`${marker.at}-${marker.kind}`}
                className={styles.waveTick}
                data-kind={marker.kind}
                data-hit={hit && marker.kind === 'boss' && marker.at === hit.at ? hit.turn : undefined}
                style={{ left: `${pct}%` }}
              />
            );
          })}
        </div>
        <input
          type="range"
          className={`stage-scrub ${styles.scrub}`}
          min={0}
          max={max}
          step={0.5}
          value={time}
          onChange={(event) => onScrub(Number(event.target.value))}
          aria-label={t('playback.scrub')}
        />
      </div>

      <span className={`stage-clock ${styles.clock}`}>
        {formatClock(time)}
        <span className={`stage-clock-total ${styles.clockTotal}`}> / {formatClock(duration)}</span>
      </span>

      <div className={styles.actions}>
        <SegmentedControl
          className="stage-playback-rates"
          label={t('playback.speed')}
          value={rate}
          onChange={onRate}
          options={[1, 2, 4].map((option) => ({ value: option, label: `${option}x`, ariaLabel: t('playback.rate', { rate: option }) }))}
        />
        <button type="button" className="ghost btn-sm" onClick={() => onScrub(0)}>
          {t('playback.reset')}
        </button>
      </div>
    </div>
  );
}
