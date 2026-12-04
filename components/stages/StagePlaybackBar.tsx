import SegmentedControl from '@/components/ui/SegmentedControl';
import styles from './StagePlaybackBar.module.css';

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
  onTogglePlay,
  onScrub,
  onRate,
}: {
  duration: number;
  time: number;
  playing: boolean;
  rate: number;
  markers: readonly TimelineMarker[];
  onTogglePlay: () => void;
  onScrub: (next: number) => void;
  onRate: (next: number) => void;
}) {
  const max = Math.max(1, Math.ceil(duration));
  const nextWave = markers.find((marker) => marker.at > time + 0.05) ?? null;

  return (
    <div className={`stage-playback ${styles.bar}`}>
      <div className={styles.transport}>
        <button type="button" className="ghost btn-sm" onClick={onTogglePlay}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className="ghost btn-sm"
          aria-label="Step back 5 seconds"
          disabled={time <= 0}
          onClick={() => onScrub(Math.max(0, Math.round((time - 5) * 2) / 2))}
        >
          −5s
        </button>
        <button
          type="button"
          className="ghost btn-sm"
          aria-label="Step forward 5 seconds"
          disabled={time >= duration}
          onClick={() => onScrub(Math.min(duration, Math.round((time + 5) * 2) / 2))}
        >
          +5s
        </button>
        <button
          type="button"
          className="ghost btn-sm"
          disabled={!nextWave}
          title={nextWave ? `Jump to ${formatClock(nextWave.at)} (${nextWave.label})` : 'No further waves'}
          onClick={() => { if (nextWave) onScrub(nextWave.at); }}
        >
          Next wave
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
          aria-label="Scrub the battle timeline"
        />
      </div>

      <span className={`stage-clock ${styles.clock}`}>
        {formatClock(time)}
        <span className={`stage-clock-total ${styles.clockTotal}`}> / {formatClock(duration)}</span>
      </span>

      <div className={styles.actions}>
        <SegmentedControl
          className="stage-playback-rates"
          label="Playback speed"
          value={rate}
          onChange={onRate}
          options={[1, 2, 4].map((option) => ({ value: option, label: `${option}x`, ariaLabel: `${option} times speed` }))}
        />
        <button type="button" className="ghost btn-sm" onClick={() => onScrub(0)}>
          Reset
        </button>
      </div>
    </div>
  );
}
