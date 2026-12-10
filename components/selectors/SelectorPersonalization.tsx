import DataLink from '@/components/account/DataLink';
import { useReleaseTable } from '@/lib/content/context';
import type { SuperMetaOperator } from '@/lib/selectors/scoring';
import { useCallback, useContext, useEffect, useState } from 'react';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { SELECTORS_TEXT } from './strings';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { DEFAULT_SELECTOR_PREFERENCES, pointLabel, ratingPoints, selectorCoverage, type SelectorCandidate, type SelectorPreferences } from '@/lib/selectors/scoring';

export function useSelectorPreferences(server: string | null) {
  const key = `arkpediaSelectorPreferences:${server ?? 'manual'}`;
  const [preferences, setPreferences] = useState(DEFAULT_SELECTOR_PREFERENCES);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
      const next = { ...DEFAULT_SELECTOR_PREFERENCES };
      if (stored?.version === 1) {
        for (const field of ['kukkikazeRating', 'communityRating', 'mainSkills'] as const) {
          if (typeof stored[field] === 'boolean') next[field] = stored[field];
        }
        for (const field of ['subSkills', 'likesIS', 'likesRA'] as const) next[field] = stored[field] === true;
        for (const field of ['arts', 'trueDamage', 'gameDestroyer', 'reveal'] as const) {
          if (typeof stored[field] === 'boolean') next[field] = stored[field];
        }
      }
      setPreferences(next);
    } catch { setPreferences(DEFAULT_SELECTOR_PREFERENCES); }
  }, [key]);
  const change = useCallback((next: SelectorPreferences) => {
    setPreferences(next);
    try { localStorage.setItem(key, JSON.stringify({ version: 1, ...next })); } catch { /* Keep the choices for this visit. */ }
  }, [key]);
  return [preferences, change] as const;
}

export default function SelectorPersonalization({ candidates, ownedNames, preferences, onChange }: {
  candidates: SelectorCandidate[];
  ownedNames: readonly string[] | null;
  preferences: SelectorPreferences;
  onChange: (next: SelectorPreferences) => void;
}) {
  const { operators: superMeta } = useReleaseTable<{ operators: SuperMetaOperator[] }>('selector-super-meta');
  const automatic = selectorCoverage(candidates, ownedNames, superMeta);
  const [showScoring, setShowScoring] = useState(false);
  const t = useSiteText(SELECTORS_TEXT);
  const { lang } = useContext(SiteTextContext);
  const YES_NO = [{ value: 'yes', label: t('yes') }, { value: 'no', label: t('no') }];
  const superMetaNames = superMeta.length ? andList(lang, superMeta.map(op => op.name)) : '';
  const coverageRows = [
    { key: 'arts', label: t('coverage.arts'), points: '+0.5', note: t('coverage.artsNote') },
    { key: 'trueDamage', label: t('coverage.trueDamage'), points: '+0.5', note: t('coverage.trueDamageNote') },
    { key: 'gameDestroyer', label: t('coverage.gameDestroyer'), points: '+1', note: superMetaNames ? t('coverage.gameDestroyerNoteNamed', { names: superMetaNames }) : t('coverage.gameDestroyerNote') },
    { key: 'reveal', label: t('coverage.reveal'), points: '+0.25', note: t('coverage.revealNote') },
  ] as const;
  return <div className="selector-personalization">
    {([{ key: 'kukkikazeRating', label: t('kukkikazeRating') }, { key: 'communityRating', label: t('communityAverage') }] as const).map(row => <div key={row.key} className="selector-personalization-row">
      <span>{row.label}</span>
      <SegmentedControl className="selector-personalization-choice" label={row.label} options={YES_NO} value={preferences[row.key] ? 'yes' : 'no'} onChange={value => onChange({ ...preferences, [row.key]: value === 'yes' })} />
    </div>)}
    <button type="button" className="ghost btn-sm" aria-expanded={showScoring} aria-controls="selector-rating-scale" onClick={() => setShowScoring(value => !value)}>{t('seeScoring')}</button>
    {showScoring && <div id="selector-rating-scale" className="selector-rating-scale">
      <div className="selector-rating-key"><span>{t('scale.key')}</span><span>{t('scale.maximum')}</span></div>
      <dl className="selector-rating-grid" aria-label={t('scale.label')}>
        {Array.from({ length: 15 }, (_, index) => (58 + index) / 10).map(rating => <div key={rating}>
          <dt>{rating.toFixed(1)}</dt><dd>{pointLabel(ratingPoints(rating)!)}</dd>
        </div>)}
      </dl>
      <p className="hint">{t('scale.note')}</p>
    </div>}
    {([{ key: 'mainSkills', label: t('mainSkills'), points: '+0.5' }, { key: 'subSkills', label: t('subSkills'), points: '+0.1' }] as const).map(row => <div key={row.key} className="selector-personalization-row">
      <span>{row.label} <span className="hint">{t('perSkill', { points: row.points })}</span></span>
      <SegmentedControl className="selector-personalization-choice" label={row.label} options={YES_NO} value={preferences[row.key] ? 'yes' : 'no'} onChange={value => onChange({ ...preferences, [row.key]: value === 'yes' })} />
    </div>)}
    {coverageRows.map(row => {
      const value = preferences[row.key] ?? automatic[row.key];
      const source = preferences[row.key] !== null ? t('from.manual') : ownedNames !== null ? value === null ? t('from.unknown') : t('from.account') : null;
      return <div key={row.key} className="selector-personalization-row">
        <div title={row.note}><span>{row.label} <span className="hint">{source !== null ? t('pointsFrom', { points: row.points, source }) : t('points', { points: row.points })}</span></span>
          {row.key === 'arts' && <small className="hint">{t('coverage.artsShort')}</small>}
          {row.key === 'reveal' && <small className="hint">{t('coverage.revealShort')}</small>}
        </div>
        <SegmentedControl className="selector-personalization-choice" label={row.label} options={YES_NO} value={value === null ? '' : value ? 'yes' : 'no'} onChange={choice => onChange({ ...preferences, [row.key]: choice === 'yes' })} />
      </div>;
    })}
    {([{ key: 'likesIS', label: t('likesIS'), module: 'IS' }, { key: 'likesRA', label: t('likesRA'), module: 'RA' }] as const).map(row => <div key={row.key} className="selector-personalization-row">
      <span>{row.label} <span className="hint">{t('likesModule', { mode: row.module })}</span></span>
      <SegmentedControl className="selector-personalization-choice" label={row.label} options={YES_NO} value={preferences[row.key] ? 'yes' : 'no'} onChange={value => onChange({ ...preferences, [row.key]: value === 'yes' })} />
    </div>)}
    <div className="selector-personalization-footer">
      <button type="button" className="ghost btn-sm" onClick={() => onChange({ ...DEFAULT_SELECTOR_PREFERENCES })}>{ownedNames === null ? t('reset') : t('useAccount')}</button>
      {ownedNames === null && <DataLink />}
    </div>
  </div>;
}

/** Names joined the reader's way: "Kjerag, Yan and Pith" in English. */
export function andList(lang: string, items: readonly string[]): string {
  try { return new Intl.ListFormat(lang, { type: 'conjunction' }).format(items); } catch { return items.join(', '); }
}
