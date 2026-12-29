import StyledSelect from '@/components/ui/StyledSelect';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { MUSIC_GAMES, type MusicGames } from '@/lib/music/songFilter';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { StandaloneAction, StandaloneSettings } from '@/lib/music/standaloneProtocol';
import { MUSIC_PLAYER_TEXT } from './playerStrings';
import css from './StandaloneOptions.module.css';

type Options = Pick<StandaloneSettings, 'streamSafe' | 'shuffle' | 'repeat' | 'games'>;
type Change = Extract<StandaloneAction, { type: keyof Options }>;

export default function StandaloneOptions({ settings, onChange, disabled }: {
  settings: Options; onChange: (change: Change) => void; disabled?: boolean;
}) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  return <div className={css.options}>
    <label className="check"><input type="checkbox" disabled={disabled} checked={settings.streamSafe}
      onChange={e => onChange({ type: 'streamSafe', value: e.target.checked })} />{text('transport.streamSafe')}</label>
    <label className="check"><input type="checkbox" disabled={disabled} checked={settings.shuffle}
      onChange={e => onChange({ type: 'shuffle', value: e.target.checked })} />{text('transport.shuffle')}</label>
    <StyledSelect label={text('overlay.repeat')} value={settings.repeat} disabled={disabled}
      options={(['off', 'all', 'one'] as const).map(value => ({ value, label: text(`transport.repeat.${value}`) }))}
      onChange={value => { if (value === 'all' || value === 'one' || value === 'off') onChange({ type: 'repeat', value }); }} />
    <SegmentedControl<MusicGames> label={text('games.label')} value={settings.games ?? 'arknights'}
      options={MUSIC_GAMES.map(value => ({ value, label: text(`games.${value}`), disabled }))}
      onChange={value => onChange({ type: 'games', value })} />
  </div>;
}
