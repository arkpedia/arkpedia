import { ContentArt } from '@/components/content/ContentImage';
import { STAT_ICONS } from '@/components/operators/OperatorGameIcon';
import { STAT_LABELS } from '@/lib/ccb/modifiers';
import type { CombatStats } from '@/lib/ccb/types';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CCB_TEXT } from './strings';
import styles from './Battleplan.module.css';

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

const STAT_LABEL_KEYS: Record<string, keyof typeof CCB_TEXT.messages> = {
  hp: 'stats.hp',
  atk: 'stats.atk',
  def: 'stats.def',
  res: 'stats.res',
  dp: 'stats.dp',
  block: 'stats.blockCount',
  interval: 'stats.intervalFull',
  redeploy: 'stats.redeployFull',
  moveSpeed: 'stats.moveSpeed',
  weight: 'stats.weight',
  aspd: 'stats.aspd',
  physicalTaken: 'stats.physicalTaken',
  artsTaken: 'stats.artsTaken',
};

export function formatStatValue(value: number | null) {
  return value == null ? '—' : numberFormat.format(value);
}

export function statChange(original: number | null, modified: number | null, format = formatStatValue) {
  const difference = modified == null || original == null ? 0 : modified - original;
  if (Math.abs(difference) < 0.00001) return null;
  return { text: `${difference > 0 ? '+' : ''}${format(difference)}`, direction: difference > 0 ? styles.higher : styles.lower };
}

export function StatGlyph({ stat }: { stat: string }) {
  const icon = STAT_ICONS[stat];
  return icon ? <ContentArt src={`/stat-icons/${icon}.webp`} className={`mode-mark ${styles.statIcon}`} aria-hidden="true" /> : null;
}

export default function StatComparison({ original, modified, label, format = formatStatValue }: {
  original: CombatStats; modified: CombatStats; label: string; format?: typeof formatStatValue;
}) {
  const t = useSiteText(CCB_TEXT);
  return <table className={styles.stats} aria-label={label}>
    <thead><tr><th scope="col">{t('stats.stat')}</th><th scope="col">{t('stats.original')}</th><th scope="col">{t('stats.modified')}</th><th scope="col">{t('stats.change')}</th></tr></thead>
    <tbody>{Object.entries(original).filter(([key]) => key !== 'aspd').map(([key, value]) => {
      const next = modified[key] ?? null;
      const change = statChange(value, next, format);
      const labelKey = STAT_LABEL_KEYS[key];
      return <tr key={key}>
        <th scope="row"><span className={styles.statLabel}><StatGlyph stat={key} />{labelKey ? t(labelKey) : STAT_LABELS[key] ?? key}</span></th>
        <td>{format(value)}</td>
        <td className={change?.direction}>{format(next)}</td>
        <td className={change?.direction}>{change?.text ?? '—'}</td>
      </tr>;
    })}</tbody>
  </table>;
}
