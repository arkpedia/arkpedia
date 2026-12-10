import { useEffect, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import type { WholeBaseResult } from '@/lib/base/wholeBaseOptimizer';
import { devOnlyStaticProps } from '@/lib/dev/devOnly';
import { BASE_LAB_TEXT } from '@/components/base/labStrings';
import { useSiteText } from '@/lib/i18n/useSiteText';

export const getStaticProps = devOnlyStaticProps;

interface WholeBaseResults {
  generatedAt: string;
  balanced: WholeBaseResult;
  total: WholeBaseResult;
}

const UNIT_DECIMALS: Record<string, number> = {
  'LMD/day': 0,
  'Precious Metals/day': 1,
  'EXP/day': 0,
};

function formatValue(value: number, unit: string): string {
  const decimals = UNIT_DECIMALS[unit] ?? 1;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function RoomTable({ result }: { result: WholeBaseResult }) {
  const t = useSiteText(BASE_LAB_TEXT);
  return (
    <div className="whole-base-table-scroll">
      <table className="whole-base-room-table">
        <thead>
          <tr>
            <th>{t('whole.room')}</th>
            <th>{t('whole.operators')}</th>
            <th className="whole-base-num">{t('whole.output')}</th>
          </tr>
        </thead>
        <tbody>
          {result.rooms.map((room) => (
            <tr key={room.label}>
              <td className="whole-base-room-cell">{room.label}</td>
              <td className="whole-base-ops-cell">{room.operators.length > 0 ? room.operators.join(', ') : t('whole.empty')}</td>
              <td className="whole-base-num">
                <span className="whole-base-val">{formatValue(room.value, room.unit)}</span>{' '}
                <span className="whole-base-unit">{room.unit}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function combinedDailyValue(result: WholeBaseResult): number {
  return Math.round(result.totals.lmd + result.totals.gold * 400 + result.totals.exp);
}

/** A signed difference, or null when the two round to the same value. */
function formatDelta(diff: number, decimals = 0): string | null {
  const rounded = decimals === 0 ? Math.round(diff) : Number(diff.toFixed(decimals));
  if (rounded === 0) return null;
  const sign = rounded > 0 ? '+' : '−';
  return `${sign}${Math.abs(rounded).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function StrategyPanel({
  title,
  description,
  result,
  compareTo,
  compareLabel,
}: {
  title: string;
  description: string;
  result: WholeBaseResult;
  compareTo: WholeBaseResult;
  compareLabel: string;
}) {
  const lmdDelta = formatDelta(result.totals.lmd - compareTo.totals.lmd, 0);
  const goldDelta = formatDelta(result.totals.gold - compareTo.totals.gold, 1);
  const expDelta = formatDelta(result.totals.exp - compareTo.totals.exp, 0);
  const totalDelta = formatDelta(combinedDailyValue(result) - combinedDailyValue(compareTo), 0);

  const t = useSiteText(BASE_LAB_TEXT);
  const versus = (delta: string | null) => delta === null ? t('whole.sameAs', { label: compareLabel }) : t('whole.versus', { delta, label: compareLabel });
  return (
    <div className="panel whole-base-strategy">
      <div className="whole-base-strategy-head">
        <h3 className="entity-title entity-title-xs whole-base-strategy-title">{title}</h3>
        <p className="whole-base-strategy-desc">{description}</p>
      </div>
      <dl className="whole-base-totals-grid" aria-label={t('whole.dailyTotals')}>
        <div className="whole-base-total-cell">
          <dt>{t('whole.metric.lmd')}</dt>
          <dd>{Math.round(result.totals.lmd).toLocaleString('en-US')}</dd>
          <span className="whole-base-delta">{versus(lmdDelta)}</span>
        </div>
        <div className="whole-base-total-cell">
          <dt>{t('whole.metric.gold')}</dt>
          <dd>{result.totals.gold.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</dd>
          <span className="whole-base-delta">{versus(goldDelta)}</span>
        </div>
        <div className="whole-base-total-cell">
          <dt>{t('whole.metric.exp')}</dt>
          <dd>{Math.round(result.totals.exp).toLocaleString('en-US')}</dd>
          <span className="whole-base-delta">{versus(expDelta)}</span>
        </div>
        <div className="whole-base-total-cell">
          <dt>{t('whole.metric.combined')}</dt>
          <dd>{combinedDailyValue(result).toLocaleString('en-US')}</dd>
          <span className="whole-base-delta">{versus(totalDelta)}</span>
        </div>
      </dl>
      <RoomTable result={result} />
      <div className="whole-base-meta">
        <div className="whole-base-meta-row">
          <span className="whole-base-meta-label">{t('whole.fixedSupport')}</span>
          <div className="whole-base-support-list">
            {result.supportPlacements.map((s) => (
              <span key={`${s.name}-${s.room}`} className="whole-base-support-tag">
                {s.name} <span className="whole-base-support-room">· {s.room}</span>
              </span>
            ))}
          </div>
        </div>
        <div className="whole-base-meta-row">
          <span className="whole-base-meta-label">{t('whole.gummy')}</span>
          <span className="whole-base-meta-value">{result.gummyPlaced ? t('whole.yes') : t('whole.no')}</span>
        </div>
      </div>
    </div>
  );
}

function StrategyComparison({ balanced, total }: { balanced: WholeBaseResult; total: WholeBaseResult }) {
  const t = useSiteText(BASE_LAB_TEXT);
  const rows = [
    {
      label: t('whole.metric.lmd'),
      balanced: Math.round(balanced.totals.lmd).toLocaleString('en-US'),
      total: Math.round(total.totals.lmd).toLocaleString('en-US'),
      delta: formatDelta(total.totals.lmd - balanced.totals.lmd, 0),
    },
    {
      label: t('whole.metric.gold'),
      balanced: balanced.totals.gold.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      total: total.totals.gold.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      delta: formatDelta(total.totals.gold - balanced.totals.gold, 1),
    },
    {
      label: t('whole.metric.exp'),
      balanced: Math.round(balanced.totals.exp).toLocaleString('en-US'),
      total: Math.round(total.totals.exp).toLocaleString('en-US'),
      delta: formatDelta(total.totals.exp - balanced.totals.exp, 0),
    },
    {
      label: t('whole.metric.combined'),
      balanced: combinedDailyValue(balanced).toLocaleString('en-US'),
      total: combinedDailyValue(total).toLocaleString('en-US'),
      delta: formatDelta(combinedDailyValue(total) - combinedDailyValue(balanced), 0),
    },
  ];

  return (
    <section className="op-section" aria-labelledby="whole-base-compare-heading">
      <div className="whole-base-section-head">
        <h2 id="whole-base-compare-heading">{t('whole.compare')}</h2>
        <div className="whole-base-jump-links">
          <a href="#strategy-balanced" className="ghost btn-sm">{t('whole.balancedShort')}</a>
          <a href="#strategy-total" className="ghost btn-sm">{t('whole.totalShort')}</a>
        </div>
      </div>
      <div className="panel whole-base-compare-panel">
        <div className="whole-base-table-scroll">
          <table className="whole-base-room-table">
            <thead>
              <tr>
                <th>{t('whole.metric')}</th>
                <th className="whole-base-num">{t('whole.balancedShort')}</th>
                <th className="whole-base-num">{t('whole.totalShort')}</th>
                <th className="whole-base-num">{t('whole.difference')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="whole-base-room-cell">{row.label}</td>
                  <td className="whole-base-num">{row.balanced}</td>
                  <td className="whole-base-num whole-base-val">{row.total}</td>
                  <td className="whole-base-num whole-base-unit">{row.delta ?? t('whole.same')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export default function WholeBaseOptimizerPage() {
  const t = useSiteText(BASE_LAB_TEXT);
  const [results, setResults] = useState<WholeBaseResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLocal, setIsLocal] = useState(false);
  const [passcode, setPasscode] = useState('');

  useEffect(() => {
    setIsLocal(window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    loadCachedResults();
  }, []);

  async function loadCachedResults() {
    setLoading(true);
    try {
      const res = await fetch('/api/dev/whole-base-optimizer-results');
      if (res.status === 404) {
        setResults(null);
        setError(null);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResults(data);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function runOptimizer() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/dev/run-whole-base-optimizer', { method: 'POST', headers: { 'x-dev-passcode': passcode } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResults(data.results);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <PageMeta title={t('whole.title')} description={t('whole.description')} noindex />

      {/* PageHeader, not a bare <header>: its Back gets the page header's room under it
          (.page-header > .back-btn), and the links and run controls its actions row. */}
      <PageHeader
        back={{ href: '/base', label: t('lab.back') }}
        eyebrow={t('whole.eyebrowAlpha')}
        title={<span className="whole-base-title-row">{t('whole.title')} <span className="whole-base-alpha-badge">{t('whole.alpha')}</span></span>}
        sub={t('whole.subAlpha')}
        actions={<>
          <Link prefetch={false} href="/base" className="ghost btn-sm">
            {t('whole.backToBase')}
          </Link>
          <Link prefetch={false} href="/optimizer" className="ghost btn-sm">
            {t('whole.perRoom')}
          </Link>
          {isLocal && (
            <div className="whole-base-run-group">
              <input
                type="password"
                className="text-input whole-base-passcode"
                placeholder={t('lab.passcode')}
                aria-label={t('lab.passcode')}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
              />
              <button type="button" className="primary btn-sm" onClick={runOptimizer} disabled={running}>
                {running ? t('whole.running') : t('lab.run')}
              </button>
            </div>
          )}
        </>}
      />

      <main>
        <section className="op-section" aria-label={t('whole.overview')}>
          <div className="whole-base-overview-grid">
            <div className="panel whole-base-overview-box">
              <p className="label-tag">{t('whole.strategyIndex', { n: '01' })}</p>
              <h2 className="entity-title entity-title-xs whole-base-overview-title">{t('whole.balanced')}</h2>
              <p className="whole-base-strategy-desc">
                {t('whole.overview.balanced')}
              </p>
            </div>
            <div className="panel whole-base-overview-box">
              <p className="label-tag">{t('whole.strategyIndex', { n: '02' })}</p>
              <h2 className="entity-title entity-title-xs whole-base-overview-title">{t('whole.total')}</h2>
              <p className="whole-base-strategy-desc">
                {t('whole.overview.total')}
              </p>
            </div>
            <div className="panel whole-base-overview-box">
              <p className="label-tag">{t('whole.overview.poolTag')}</p>
              <h2 className="entity-title entity-title-xs whole-base-overview-title">{t('whole.overview.poolTitle')}</h2>
              <p className="whole-base-strategy-desc">
                {t('whole.overview.pool')}
              </p>
            </div>
          </div>
        </section>

        {loading && <div className="notice" role="status">{t('whole.loading')}</div>}
        {error && !results && <div className="notice notice-danger" role="alert">{error}</div>}
        {error && results && <div className="notice notice-danger whole-base-inline-notice" role="alert">{error}</div>}

        {!loading && !results && !error && (
          <section className="op-section" aria-labelledby="whole-base-empty-heading">
            <div className="panel whole-base-empty">
              <p className="label-tag">{t('whole.ready')}</p>
              <h2 id="whole-base-empty-heading" className="entity-title entity-title-sm whole-base-empty-title">
                {t('whole.noneTitle')}
              </h2>
              <p className="whole-base-empty-copy">
                {isLocal ? t('whole.noneLocal') : t('whole.noneRemote')}
              </p>
              <div className="whole-base-empty-actions">
                {isLocal && (
                  <button type="button" className="primary btn-sm" onClick={runOptimizer} disabled={running}>
                    {running ? t('whole.running') : t('lab.run')}
                  </button>
                )}
                <Link prefetch={false} href="/base" className="ghost btn-sm">
                  {t('whole.openBase')}
                </Link>
              </div>
            </div>
          </section>
        )}

        {results && (
          <>
            <p className="hint whole-base-timestamp">
              {t('whole.lastComputed', { date: new Date(results.generatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) })}
            </p>
            <StrategyComparison balanced={results.balanced} total={results.total} />
            <section id="strategy-balanced" className="op-section">
              <h2>{t('whole.balanced')}</h2>
              <StrategyPanel
                title={t('whole.balancedTitle')}
                description={t('whole.balancedText')}
                result={results.balanced}
                compareTo={results.total}
                compareLabel={t('whole.totalShort')}
              />
            </section>
            <section id="strategy-total" className="op-section">
              <h2>{t('whole.total')}</h2>
              <StrategyPanel
                title={t('whole.totalTitle')}
                description={t('whole.totalText')}
                result={results.total}
                compareTo={results.balanced}
                compareLabel={t('whole.balancedShort')}
              />
            </section>
          </>
        )}
      </main>
    </>
  );
}