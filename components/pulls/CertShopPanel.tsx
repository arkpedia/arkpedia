import styles from '@/styles/pulls/pulls-workspace.module.css';
import { ContentImg } from '@/components/content/ContentImage';
import InfoPopover from '@/components/ui/InfoPopover';
import NumberInput from '@/components/ui/NumberInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { formatNumber } from '@/lib/pulls/format';
import {
  type GreenTier1Pulls,
  type IncomeSettings,
} from '@/lib/pulls/incomeSettings';
import { dailyRecruitAverage, DEFAULT_DAILY_RECRUITS } from '@/lib/pulls/recruitmentCertificates';

const ICON_RECRUIT = '/material-icons/Recruitment%20Permit.webp';
const ICON_YELLOW = '/material-icons/Distinction%20Certificate.webp';
const ICON_GREEN = '/material-icons/Commendation%20Certificate.webp';
const ICON_PERMIT = '/material-icons/Headhunting%20Permit.webp';
const ICON_ORUNDUM = '/material-icons/Orundum.webp';

interface YellowShopSummary {
  rows: readonly { month: string; budget: number; earned: number; recruited: number; spent: number; pulls: number; short: number }[];
  spent: number;
  pulls: number;
  left: number;
  earnedTotal: number;
  recruitedTotal: number;
}

interface GreenShopSummary {
  rows: readonly { month: string; earned: number; recruited: number; weekly: number; skipped: boolean; spent: number; orundum: number; permits: number; pulls: number }[];
  months: number;
  spent: number;
  orundum: number;
  permits: number;
  pulls: number;
  left: number;
  earnedTotal: number;
  recruitedTotal: number;
  weeklyTotal: number;
}

interface Props {
  settings: IncomeSettings;
  onChange: (settings: IncomeSettings) => void;
  yellowHeld: number;
  greenCerts: string;
  onGreenCertsChange: (value: string) => void;
  certSpending: Readonly<Record<string, number>>;
  onCertSpendingChange: (month: string, amount: number) => void;
  yellowSummary: YellowShopSummary;
  greenSummary: GreenShopSummary;
  monthlyRecruitYellow: number;
  monthlyRecruitGreen: number;
  imported: boolean;
  walletLocked?: boolean;
}

const RATE_MODE_OPTIONS = [
  { value: 'fixed' as const, label: 'Daily' },
  { value: 'range' as const, label: 'Range' },
];

const TIER1_OPTIONS = [
  { value: 0 as GreenTier1Pulls, label: '0' },
  { value: 1 as GreenTier1Pulls, label: '1' },
  { value: 2 as GreenTier1Pulls, label: '2' },
  { value: 3 as GreenTier1Pulls, label: 'All (3)' },
];

export default function CertShopPanel({
  settings,
  onChange,
  yellowHeld,
  greenCerts,
  onGreenCertsChange,
  certSpending,
  onCertSpendingChange,
  yellowSummary,
  greenSummary,
  monthlyRecruitYellow,
  monthlyRecruitGreen,
  imported,
  walletLocked = false,
}: Props) {
  const daily = settings.recruitmentDaily ?? { min: DEFAULT_DAILY_RECRUITS };
  const mode: 'fixed' | 'range' = daily.max !== undefined ? 'range' : 'fixed';
  const yellowEnabled = !!settings.certificates;
  const greenEnabled = !!settings.greenCertificates;
  const isManualYellow = settings.yellowCertMode === 'manual';
  const tier1: GreenTier1Pulls = settings.greenTier1Pulls ?? 3;
  const tier2 = tier1 === 3 && (settings.greenTier2 ?? true);
  const tier3 = settings.greenTier3Pulls ?? 0;

  const greenFlowParts = [
    greenSummary.recruitedTotal > 0 ? `+${formatNumber(greenSummary.recruitedTotal)} rec` : null,
    greenSummary.earnedTotal > 0 ? `+${formatNumber(greenSummary.earnedTotal)} banners` : null,
    greenSummary.weeklyTotal > 0 ? `+${formatNumber(greenSummary.weeklyTotal)} wk` : null,
    greenEnabled ? `${formatNumber(greenSummary.left)} left` : null,
  ].filter((part): part is string => part !== null);

  const rate = (value: number) => Math.max(0, Math.min(100_000, value));
  const setDaily = (min: number, max?: number) => {
    const { recruitmentPer30Days: _, ...rest } = settings;
    onChange({ ...rest, recruitmentDaily: { min, ...(max === undefined ? {} : { max }) } });
  };

  const selectMode = (selected: 'fixed' | 'range') => {
    if (selected === 'range') setDaily(0, daily.max ?? daily.min);
    else setDaily(dailyRecruitAverage(daily));
  };

  function changeBound(bound: 'min' | 'max', input: number, committed = false) {
    if (!Number.isFinite(input)) return;
    let min = bound === 'min' ? rate(input) : daily.min;
    let max = bound === 'max' ? rate(input) : daily.max ?? daily.min;
    if (min > max) {
      // NumberInput keeps the draft. A partial "2" may still become "2.75".
      if (!committed) return;
      if (bound === 'min') max = min;
      else min = max;
    }
    setDaily(min, max);
  }

  return (
    <div className={styles.certPanel} role="region" aria-label="Certificate shops">
      <div className={styles.certRecruitBar}>
        <div className={styles.certRecruitInputs}>
          <span className={styles.certRecruitLabel}>
            <ContentImg src={ICON_RECRUIT} alt="" width={20} height={20} />
            <span>Daily recruits</span>
          </span>
          {mode === 'fixed' ? (
            <NumberInput
              className={`number-input ${styles.certSmallInput}`}
              min="0"
              max="100000"
              step="any"
              aria-label="Recruits per day"
              value={daily.min}
              onChange={e => setDaily(rate(e.target.valueAsNumber))}
            />
          ) : (
            <span className={styles.certRangePair}>
              <NumberInput
                className={`number-input ${styles.certSmallInput}`}
                min="0"
                max="100000"
                step="any"
                aria-label="Minimum per day"
                value={daily.min}
                onChange={e => changeBound('min', e.target.valueAsNumber)}
                onBlur={e => changeBound('min', e.target.valueAsNumber, true)}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              />
              <span aria-hidden="true">–</span>
              <NumberInput
                className={`number-input ${styles.certSmallInput}`}
                min="0"
                max="100000"
                step="any"
                aria-label="Maximum per day"
                value={daily.max ?? daily.min}
                onChange={e => changeBound('max', e.target.valueAsNumber)}
                onBlur={e => changeBound('max', e.target.valueAsNumber, true)}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              />
            </span>
          )}
          <SegmentedControl
            label="Recruitment rate mode"
            value={mode}
            onChange={selectMode}
            options={RATE_MODE_OPTIONS}
          />
        </div>
        <div className={styles.certRecruitPreview}>
          <span className={styles.certInlineStat} title="Estimated Yellow certs from daily recruitment over 30 days">
            +<ContentImg src={ICON_YELLOW} alt="" width={16} height={16} />~{formatNumber(monthlyRecruitYellow)}
          </span>
          <span aria-hidden="true">·</span>
          <span className={styles.certInlineStat} title="Estimated Green certs from daily recruitment over 30 days">
            +<ContentImg src={ICON_GREEN} alt="" width={16} height={16} />~{formatNumber(monthlyRecruitGreen)}
          </span>
          <span className={styles.certDim}>/30d</span>
          {imported && <span className={styles.certBadge}>Imported roster</span>}
        </div>
      </div>

      <div className={styles.certColumns}>
        <div className={styles.certColumn} role="region" aria-label="Yellow cert shop">
          <div className={styles.certHead}>
            <div className={styles.certHeadTitle}>
              <ContentImg src={ICON_YELLOW} alt="" width={22} height={22} />
              <span className={styles.certName}>Yellow</span>
              <InfoPopover label="How Yellow cert shop works">
                <p><strong>Income:</strong> Held Yellow certs + daily recruitments + planned non-Kernel banner pulls (Kernel pulls earn blue certs).</p>
                <p><strong>Rates:</strong> {imported ? 'Uses your imported roster potentials and excess token trades for known pools.' : 'Assumes max-potential 4★ token trades (1 cert), first-hire 5★/6★, and extra featured 5★ copies.'}</p>
                <p><strong>Monthly reset:</strong> Resets on the 1st of each server month (04:00). Default waits for 258 certs to buy the full 38-pull set; unused certs carry over.</p>
                <p><strong>Override:</strong> Open Manual override to set per-month caps (tiers: 10 / 28 / 68 / 138 / 258 for 1 / 3 / 8 / 18 / 38 pulls) or hold certs for shoperators.</p>
              </InfoPopover>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={yellowEnabled}
                aria-label="Include Yellow cert shop"
                onChange={e => onChange({ ...settings, certificates: e.target.checked })}
              />
              On
            </label>
          </div>

          <div className={`${styles.certBody}${yellowEnabled ? '' : ` ${styles.certMuted}`}`}>
            <div className={styles.certResult}>
              <span className={styles.certPullTotal}>
                +<ContentImg src={ICON_PERMIT} alt="" width={18} height={18} />
                <strong>{yellowEnabled ? formatNumber(yellowSummary.pulls) : '0'}</strong>
                <span>pulls</span>
              </span>
              <span className={styles.certFlow}>
                <span className={styles.certInlineStat}>
                  <ContentImg src={ICON_YELLOW} alt="" width={15} height={15} />
                  {formatNumber(yellowHeld)}
                </span>
                {yellowSummary.recruitedTotal > 0 && <> · +{formatNumber(yellowSummary.recruitedTotal)} rec</>}
                {yellowSummary.earnedTotal > 0 && <> · +{formatNumber(yellowSummary.earnedTotal)} banners</>}
                {yellowEnabled && !isManualYellow && yellowSummary.pulls > 0 && <> · {Math.floor(yellowSummary.pulls / 38)}×38</>}
                {yellowEnabled && <> · {formatNumber(yellowSummary.left)} left</>}
              </span>
            </div>

            <div className={styles.certControls}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!settings.yellowBoughtThisMonth}
                  onChange={e => onChange({ ...settings, yellowBoughtThisMonth: e.target.checked })}
                />
                Bought this month
              </label>
              <span className={styles.certBadge}>{isManualYellow ? 'Manual caps' : 'Wait for 258'}</span>
            </div>

            <details className={styles.certOverride}>
              <summary>Manual override{isManualYellow ? ' · active' : ''}</summary>
              <div className={styles.certOverrideBody}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={isManualYellow}
                    onChange={e => onChange({ ...settings, yellowCertMode: e.target.checked ? 'manual' : 'auto' })}
                  />
                  Custom monthly budgets
                </label>
                {isManualYellow ? (
                  <div className="pulls-cert-months">
                    {yellowSummary.rows.map((row, index) => {
                      const skipped = index === 0 && !!settings.yellowBoughtThisMonth;
                      return (
                        <label key={row.month}>
                          {row.month}
                          <NumberInput
                            min="0"
                            max="258"
                            step="1"
                            disabled={skipped}
                            title={skipped ? 'Already bought this month' : undefined}
                            aria-label={`Yellow cert spending ${row.month}`}
                            value={certSpending[row.month] ?? 0}
                            onChange={e => onCertSpendingChange(row.month, Math.max(0, Math.min(258, Math.floor(Number(e.target.value) || 0))))}
                          />
                          <span>
                            {row.earned > 0 && <>~{row.earned} banner · </>}
                            {row.recruited > 0 && <>~{row.recruited} rec · </>}
                            {skipped ? 'bought this month' : (
                              <>
                                {row.spent} certs → {row.pulls} pulls
                                {row.short ? ` · ${row.short} certs short` : ''}
                              </>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="hint">Auto mode waits until 258 certs, then buys 38 pulls once per month.</p>
                )}
              </div>
            </details>
          </div>
        </div>

        <div className={styles.certColumn} role="region" aria-label="Green cert shop">
          <div className={styles.certHead}>
            <div className={styles.certHeadTitle}>
              <ContentImg src={ICON_GREEN} alt="" width={22} height={22} />
              <span className={styles.certName}>Green</span>
              <InfoPopover label="How Green cert shop works">
                <p><strong>Income:</strong> Held Green certs + daily recruitments + all planned banner pulls (including Kernel) + weekly missions (+20/wk when enabled).</p>
                <p><strong>Rates:</strong> 3★ dupes give 5 certs (10 at pot 6 with token trade); 4★ dupes give 30 certs. {imported ? 'Uses your imported potentials for known pools.' : 'Assumes pot-6 3★/4★ (~19/pull on banners, ~14/recruit).'}</p>
                <p><strong>Monthly reset:</strong> Resets on the 1st of each server month (04:00); unused certs carry over.</p>
                <p><strong>Tiers:</strong> Tier 1 has 600 Orundum + 2 Permits (720 certs, or 1,490 to clear Tier 1). Tier 2 adds 2 Permits (450 each; 2,390 total). Tier 3 unlocks after clearing Tier 1 + Tier 2 (9,190 certs) at 50 certs per 30 Orundum (1,000/pull).</p>
              </InfoPopover>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={greenEnabled}
                aria-label="Include Green cert shop"
                onChange={e => onChange({ ...settings, greenCertificates: e.target.checked })}
              />
              On
            </label>
          </div>

          <div className={`${styles.certBody}${greenEnabled ? '' : ` ${styles.certMuted}`}`}>
            <div className={styles.certResult}>
              <span className={styles.certPullTotal}>
                +<ContentImg src={ICON_PERMIT} alt="" width={18} height={18} />
                <strong>{greenEnabled ? formatNumber(greenSummary.pulls) : '0'}</strong>
                <span>pulls</span>
              </span>
              {greenFlowParts.length > 0 && (
                <span className={styles.certFlow}>{greenFlowParts.join(' · ')}</span>
              )}
            </div>

            <div className={styles.certControls}>
              <label className={styles.certHeldInput}>
                <ContentImg src={ICON_GREEN} alt="" width={16} height={16} />
                <input
                  type="text"
                  inputMode="numeric"
                  className={`number-input ${styles.certHeldField}`}
                  aria-label="Green certs"
                  placeholder="0"
                  value={greenCerts}
                  readOnly={walletLocked}
                  onFocus={e => e.currentTarget.select()}
                  onClick={e => e.currentTarget.select()}
                  onChange={e => /^\d{0,8}$/.test(e.target.value) && Number(e.target.value) <= 10_000_000 && onGreenCertsChange(e.target.value)}
                />
                <span className={styles.certDim}>held</span>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!settings.greenBoughtThisMonth}
                  onChange={e => onChange({ ...settings, greenBoughtThisMonth: e.target.checked })}
                />
                Bought this month
              </label>
            </div>

            <div className={styles.certTiers}>
              <div className={styles.certTierRow}>
                <span className={styles.certTierLabel}>Tier 1</span>
                <SegmentedControl
                  label="Green cert Tier 1 pulls"
                  value={tier1}
                  onChange={value => onChange({
                    ...settings,
                    greenTier1Pulls: value,
                    ...(value < 3 ? { greenTier2: false, greenTier3Pulls: 0 } : {}),
                  })}
                  options={TIER1_OPTIONS}
                />
                <span className={styles.certTierMeta}>
                  {tier1 === 0 ? 'Off' : (
                    <>
                      <ContentImg src={ICON_ORUNDUM} alt="" width={15} height={15} />600
                      {tier1 >= 2 && <> + <ContentImg src={ICON_PERMIT} alt="" width={15} height={15} />{tier1 - 1}</>}
                      {' · '}
                      {tier1 === 1 ? '240' : tier1 === 2 ? '480' : tier2 ? '1,490 clear' : '720'}
                    </>
                  )}
                </span>
              </div>

              {tier1 === 3 && (
                <div className={styles.certTierRow}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={tier2}
                      onChange={e => onChange({
                        ...settings,
                        greenTier2: e.target.checked,
                        ...(!e.target.checked ? { greenTier3Pulls: 0 } : {}),
                      })}
                    />
                    Tier 2
                  </label>
                  <span className={styles.certTierMeta}>
                    +<ContentImg src={ICON_PERMIT} alt="" width={15} height={15} />2 · 2,390 total
                  </span>
                </div>
              )}

              {tier1 === 3 && tier2 && (
                <div className={styles.certTierRow}>
                  <label className={styles.certTier3Label}>
                    <span>Tier 3</span>
                    <NumberInput
                      className={`number-input ${styles.certSmallInput}`}
                      min="0"
                      max="999"
                      step="1"
                      aria-label="Green cert Tier 3 pulls per month"
                      value={tier3}
                      onChange={e => onChange({
                        ...settings,
                        greenTier3Pulls: Math.max(0, Math.min(999, Math.floor(e.target.valueAsNumber || 0))),
                      })}
                    />
                    <span className={styles.certDim}>/mo</span>
                  </label>
                  <span className={styles.certTierMeta}>
                    +<ContentImg src={ICON_ORUNDUM} alt="" width={15} height={15} />600 · <ContentImg src={ICON_GREEN} alt="" width={15} height={15} />1,000/pull after 9,190
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
