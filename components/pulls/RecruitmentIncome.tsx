import styles from '@/styles/pulls/pulls-workspace.module.css';
import NumberInput from '@/components/ui/NumberInput';
import type { IncomeSettings } from '@/lib/pulls/incomeSettings';
import { dailyRecruitAverage } from '@/lib/pulls/recruitmentCertificates';

interface Props {
  settings: IncomeSettings;
  onChange: (settings: IncomeSettings) => void;
  monthly: number;
  imported: boolean;
}

export default function RecruitmentIncome({ settings, onChange, monthly, imported }: Props) {
  const daily = settings.recruitmentDaily ?? { min: 0 };
  const mode = daily.max !== undefined ? 'range' : !settings.recruitmentDaily && settings.recruitmentPer30Days !== undefined ? 'manual' : 'fixed';
  const setDaily = (min: number, max?: number) => onChange({ ...settings, recruitmentDaily: { min, ...(max === undefined ? {} : { max }) } });
  const selectMode = (selected: string) => {
    if (selected === 'manual') onChange({ ...settings, recruitmentDaily: undefined, recruitmentPer30Days: settings.recruitmentPer30Days ?? 0 });
    else if (selected === 'range') setDaily(daily.min, daily.max ?? daily.min);
    else setDaily(dailyRecruitAverage(daily));
  };
  const rate = (value: number) => Math.max(0, Math.min(100_000, value));
  return <fieldset className={styles.recruitment}>
    <legend>Recruitment income</legend>
    <div className={styles.recruitmentOptions}>
      {(['fixed', 'range', 'manual'] as const).map((value, i) => <label className="check" key={value}>
        <input type="radio" name="recruitment-income-mode" checked={mode === value} onChange={() => selectMode(value)} />
        {['Daily average', 'Daily range', 'Manual certs'][i]}
      </label>)}
    </div>
    {mode === 'manual'
      ? <label>Estimated recruitment certs per 30 days <NumberInput min="0" max="999" step="1" value={settings.recruitmentPer30Days ?? 0} onChange={e => onChange({ ...settings, recruitmentPer30Days: Math.min(999, Math.max(0, Math.floor(e.target.valueAsNumber))) })} /></label>
      : <>
        <div className={styles.recruitmentOptions}>
          {mode === 'fixed' ? <label>Recruits per day <NumberInput min="0" max="100000" step="any" value={daily.min} onChange={e => setDaily(rate(e.target.valueAsNumber))} /></label> : <>
            <label>Minimum per day <NumberInput min="0" max="100000" step="any" value={daily.min} onChange={e => {
              const min = rate(e.target.valueAsNumber); setDaily(min, Math.max(daily.max ?? 0, min));
            }} /></label>
            <label>Maximum per day <NumberInput min="0" max="100000" step="any" value={daily.max ?? 0} onChange={e => {
              const max = rate(e.target.valueAsNumber); setDaily(Math.min(daily.min, max), max);
            }} /></label>
          </>}
          <span>{mode === 'range' && <>{dailyRecruitAverage(daily)} recruits/day on average · </>}~{monthly} certs in the next 30 days</span>
        </div>
        <details><summary>Estimate assumptions</summary><p className="hint">Long timers and guaranteed tags when available. The planning mix assumes 79.5% 3★, 20% 4★ and 0.5% 5★, shared equally within each rarity in the Global recruitment pool. Rare Top Operator tags are excluded. {imported ? 'First hires, duplicates and excess tokens use your imported potentials and projected hires.' : 'Without a matching roster, 3★ and 4★ recruits start at max potential and 5★ recruits start unowned.'}</p></details>
      </>}
  </fieldset>;
}
