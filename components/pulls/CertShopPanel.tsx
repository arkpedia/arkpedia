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
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';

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
  through: string;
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
  through,
}: Props) {
  const text = useSiteText(PULLS_TEXT);
  const rateModeOptions = [
    { value: 'fixed' as const, label: text('cert.rateDaily') },
    { value: 'range' as const, label: text('cert.rateRange') },
  ];
  const tier1Options = [
    { value: 0 as GreenTier1Pulls, label: '0' },
    { value: 1 as GreenTier1Pulls, label: '1' },
    { value: 2 as GreenTier1Pulls, label: '2' },
    { value: 3 as GreenTier1Pulls, label: text('cert.tier1All') },
  ];
  const daily = settings.recruitmentDaily ?? { min: DEFAULT_DAILY_RECRUITS };
  const mode: 'fixed' | 'range' = daily.max !== undefined ? 'range' : 'fixed';
  const yellowEnabled = !!settings.certificates;
  const greenEnabled = !!settings.greenCertificates;
  const isManualYellow = settings.yellowCertMode === 'manual';
  const tier1: GreenTier1Pulls = settings.greenTier1Pulls ?? 3;
  const tier2 = tier1 === 3 && (settings.greenTier2 ?? true);
  const tier3 = settings.greenTier3Pulls ?? 0;

  const greenFlowParts = [
    greenSummary.recruitedTotal > 0 ? text('cert.flow.recruits', { count: formatNumber(greenSummary.recruitedTotal) }) : null,
    greenSummary.earnedTotal > 0 ? text('cert.flow.banners', { count: formatNumber(greenSummary.earnedTotal) }) : null,
    greenSummary.weeklyTotal > 0 ? text('cert.flow.weekly', { count: formatNumber(greenSummary.weeklyTotal) }) : null,
    greenEnabled ? text('cert.flow.left', { count: formatNumber(greenSummary.left) }) : null,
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
    <details className={styles.certPanel}>
      <summary className={styles.certSummary}>
        <span>{text('cert.shops')} <small>{text('columns.until')} {through}</small></span>
        <span>
          <ContentImg src={ICON_YELLOW} alt="" width={20} height={20} />
          {text('cert.yellow.name')}{' '}
          {yellowEnabled ? '+' + formatNumber(yellowSummary.pulls) : text('cert.off')}
          <ContentImg src={ICON_GREEN} alt="" width={20} height={20} />
          {text('cert.green.name')}{' '}
          {greenEnabled ? '+' + formatNumber(greenSummary.pulls) : text('cert.off')} {text('cert.pulls')}
        </span>
      </summary>
      <div className={styles.certRecruitBar}>
        <div className={styles.certRecruitInputs}>
          <span className={styles.certRecruitLabel}>
            <ContentImg src={ICON_RECRUIT} alt="" width={20} height={20} />
            <span>{text('cert.dailyRecruits')}</span>
          </span>
          {mode === 'fixed' ? (
            <NumberInput
              className={`number-input ${styles.certSmallInput}`}
              min="0"
              max="100000"
              step="any"
              aria-label={text('cert.perDay')}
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
                aria-label={text('cert.minPerDay')}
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
                aria-label={text('cert.maxPerDay')}
                value={daily.max ?? daily.min}
                onChange={e => changeBound('max', e.target.valueAsNumber)}
                onBlur={e => changeBound('max', e.target.valueAsNumber, true)}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              />
            </span>
          )}
          <SegmentedControl
            label={text('cert.rateMode')}
            value={mode}
            onChange={selectMode}
            options={rateModeOptions}
          />
        </div>
        <div className={styles.certRecruitPreview}>
          <span className={styles.certInlineStat} title={text('cert.yellow.estimate')}>
            +<ContentImg src={ICON_YELLOW} alt="" width={16} height={16} />~{formatNumber(monthlyRecruitYellow)}
          </span>
          <span aria-hidden="true">·</span>
          <span className={styles.certInlineStat} title={text('cert.green.estimate')}>
            +<ContentImg src={ICON_GREEN} alt="" width={16} height={16} />~{formatNumber(monthlyRecruitGreen)}
          </span>
          <span className={styles.certDim}>{text('cert.per30d')}</span>
          {imported && <span className={styles.certBadge}>{text('cert.importedRoster')}</span>}
        </div>
      </div>

      <div className={styles.certColumns}>
        <div className={styles.certColumn} role="region" aria-label={text('cert.yellow.shop')}>
          <div className={styles.certHead}>
            <div className={styles.certHeadTitle}>
              <ContentImg src={ICON_YELLOW} alt="" width={22} height={22} />
              <span className={styles.certName}>{text('cert.yellow.name')}</span>
              <InfoPopover label={text('cert.yellow.about')}>
                <p><strong>{text('cert.about.income')}</strong> {imported ? text('cert.yellow.incomeImported') : text('cert.yellow.income')}</p>
                <p><strong>{text('cert.about.reset')}</strong> {text('cert.about.resetText')}</p>
                <p><strong>{text('cert.about.tiers')}</strong> {text('cert.yellow.tiers')}</p>
              </InfoPopover>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={yellowEnabled}
                aria-label={text('cert.yellow.include')}
                onChange={e => onChange({ ...settings, certificates: e.target.checked })}
              />
              {text('cert.on')}
            </label>
          </div>

          <div className={`${styles.certBody}${yellowEnabled ? '' : ` ${styles.certMuted}`}`}>
            <div className={styles.certResult}>
              <span className={styles.certPullTotal}>
                +<ContentImg src={ICON_PERMIT} alt="" width={18} height={18} />
                <strong>{yellowEnabled ? formatNumber(yellowSummary.pulls) : '0'}</strong>
                <span>{text('cert.pulls')}</span>
              </span>
              <span className={styles.certFlow}>
                <span className={styles.certInlineStat}>
                  <ContentImg src={ICON_YELLOW} alt="" width={15} height={15} />
                  {formatNumber(yellowHeld)}
                </span>
                {yellowSummary.recruitedTotal > 0 && <> · {text('cert.flow.recruits', { count: formatNumber(yellowSummary.recruitedTotal) })}</>}
                {yellowSummary.earnedTotal > 0 && <> · {text('cert.flow.banners', { count: formatNumber(yellowSummary.earnedTotal) })}</>}
                {yellowEnabled && !isManualYellow && yellowSummary.pulls > 0 && <> · {Math.floor(yellowSummary.pulls / 38)}×38</>}
                {yellowEnabled && <> · {text('cert.flow.left', { count: formatNumber(yellowSummary.left) })}</>}
              </span>
            </div>

            <div className={styles.certControls}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!settings.yellowBoughtThisMonth}
                  onChange={e => onChange({ ...settings, yellowBoughtThisMonth: e.target.checked })}
                />
                {text('cert.boughtThisMonth')}
              </label>
              <span className={styles.certBadge}>{isManualYellow ? text('cert.yellow.manualCaps') : text('cert.yellow.wait')}</span>
            </div>

            <details className={styles.certOverride}>
              <summary>{isManualYellow ? text('cert.yellow.overrideActive') : text('cert.yellow.override')}</summary>
              <div className={styles.certOverrideBody}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={isManualYellow}
                    onChange={e => onChange({ ...settings, yellowCertMode: e.target.checked ? 'manual' : 'auto' })}
                  />
                  {text('cert.yellow.custom')}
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
                            title={skipped ? text('cert.yellow.alreadyBought') : undefined}
                            aria-label={text('cert.yellow.spending', { month: row.month })}
                            value={certSpending[row.month] ?? 0}
                            onChange={e => onCertSpendingChange(row.month, Math.max(0, Math.min(258, Math.floor(Number(e.target.value) || 0))))}
                          />
                          <span>
                            {row.earned > 0 && <>{text('cert.month.banner', { count: row.earned })} · </>}
                            {row.recruited > 0 && <>{text('cert.month.recruits', { count: row.recruited })} · </>}
                            {skipped ? text('cert.month.bought') : (
                              <>
                                {text('cert.month.spent', { certs: row.spent, pulls: row.pulls })}
                                {row.short ? ` · ${text('cert.month.short', { count: row.short })}` : ''}
                              </>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="hint">{text('cert.yellow.auto')}</p>
                )}
              </div>
            </details>
          </div>
        </div>

        <div className={styles.certColumn} role="region" aria-label={text('cert.green.shop')}>
          <div className={styles.certHead}>
            <div className={styles.certHeadTitle}>
              <ContentImg src={ICON_GREEN} alt="" width={22} height={22} />
              <span className={styles.certName}>{text('cert.green.name')}</span>
              <InfoPopover label={text('cert.green.about')}>
                <p><strong>{text('cert.about.income')}</strong> {imported ? text('cert.green.incomeImported') : text('cert.green.income')}</p>
                <p><strong>{text('cert.about.reset')}</strong> {text('cert.about.resetText')}</p>
                <p><strong>{text('cert.about.tiers')}</strong> {text('cert.green.tiers')}</p>
              </InfoPopover>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={greenEnabled}
                aria-label={text('cert.green.include')}
                onChange={e => onChange({ ...settings, greenCertificates: e.target.checked })}
              />
              {text('cert.on')}
            </label>
          </div>

          <div className={`${styles.certBody}${greenEnabled ? '' : ` ${styles.certMuted}`}`}>
            <div className={styles.certResult}>
              <span className={styles.certPullTotal}>
                +<ContentImg src={ICON_PERMIT} alt="" width={18} height={18} />
                <strong>{greenEnabled ? formatNumber(greenSummary.pulls) : '0'}</strong>
                <span>{text('cert.pulls')}</span>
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
                  aria-label={text('cert.green.held')}
                  placeholder="0"
                  value={greenCerts}
                  readOnly={walletLocked}
                  onFocus={e => e.currentTarget.select()}
                  onClick={e => e.currentTarget.select()}
                  onChange={e => /^\d{0,8}$/.test(e.target.value) && Number(e.target.value) <= 10_000_000 && onGreenCertsChange(e.target.value)}
                />
                <span className={styles.certDim}>{text('cert.heldUnit')}</span>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!settings.greenBoughtThisMonth}
                  onChange={e => onChange({ ...settings, greenBoughtThisMonth: e.target.checked })}
                />
                {text('cert.boughtThisMonth')}
              </label>
            </div>

            <div className={styles.certTiers}>
              <div className={styles.certTierRow}>
                <span className={styles.certTierLabel}>{text('cert.tier1')}</span>
                <SegmentedControl
                  label={text('cert.tier1Pulls')}
                  value={tier1}
                  onChange={value => onChange({
                    ...settings,
                    greenTier1Pulls: value,
                    ...(value < 3 ? { greenTier2: false, greenTier3Pulls: 0 } : {}),
                  })}
                  options={tier1Options}
                />
                <span className={styles.certTierMeta}>
                  {tier1 === 0 ? text('cert.off') : (
                    <>
                      <ContentImg src={ICON_ORUNDUM} alt="" width={15} height={15} />600
                      {tier1 >= 2 && <> + <ContentImg src={ICON_PERMIT} alt="" width={15} height={15} />{tier1 - 1}</>}
                      {' · '}
                      {tier1 === 1 ? '240' : tier1 === 2 ? '480' : tier2 ? text('cert.tier1Clear') : '720'}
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
                    {text('cert.tier2')}
                  </label>
                  <span className={styles.certTierMeta}>
                    +<ContentImg src={ICON_PERMIT} alt="" width={15} height={15} />2 · {text('cert.tier2Total')}
                  </span>
                </div>
              )}

              {tier1 === 3 && tier2 && (
                <div className={styles.certTierRow}>
                  <label className={styles.certTier3Label}>
                    <span>{text('cert.tier3')}</span>
                    <NumberInput
                      className={`number-input ${styles.certSmallInput}`}
                      min="0"
                      max="999"
                      step="1"
                      aria-label={text('cert.tier3Pulls')}
                      value={tier3}
                      onChange={e => onChange({
                        ...settings,
                        greenTier3Pulls: Math.max(0, Math.min(999, Math.floor(e.target.valueAsNumber || 0))),
                      })}
                    />
                    <span className={styles.certDim}>{text('cert.perMonth')}</span>
                  </label>
                  <span className={styles.certTierMeta}>
                    +<ContentImg src={ICON_ORUNDUM} alt="" width={15} height={15} />600 · <ContentImg src={ICON_GREEN} alt="" width={15} height={15} />{text('cert.tier3Meta')}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </details>
  );
}
