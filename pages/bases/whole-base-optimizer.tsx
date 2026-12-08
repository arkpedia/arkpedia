import { useEffect, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import type { WholeBaseResult } from '@/lib/base/wholeBaseOptimizer';
import { devOnlyStaticProps } from '@/lib/dev/devOnly';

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
  return (
    <div className="whole-base-table-scroll">
      <table className="whole-base-room-table">
        <thead>
          <tr>
            <th>Room</th>
            <th>Operators</th>
            <th className="whole-base-num">Output</th>
          </tr>
        </thead>
        <tbody>
          {result.rooms.map((room) => (
            <tr key={room.label}>
              <td className="whole-base-room-cell">{room.label}</td>
              <td className="whole-base-ops-cell">{room.operators.length > 0 ? room.operators.join(', ') : '(empty)'}</td>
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

function formatDelta(diff: number, decimals = 0): string {
  const rounded = decimals === 0 ? Math.round(diff) : Number(diff.toFixed(decimals));
  if (rounded === 0) return 'Same';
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

  return (
    <div className="panel whole-base-strategy">
      <div className="whole-base-strategy-head">
        <h3 className="entity-title entity-title-xs whole-base-strategy-title">{title}</h3>
        <p className="whole-base-strategy-desc">{description}</p>
      </div>
      <dl className="whole-base-totals-grid" aria-label="Daily output totals">
        <div className="whole-base-total-cell">
          <dt>LMD / day</dt>
          <dd>{Math.round(result.totals.lmd).toLocaleString('en-US')}</dd>
          <span className="whole-base-delta">{lmdDelta === 'Same' ? `Same as ${compareLabel}` : `${lmdDelta} vs ${compareLabel}`}</span>
        </div>
        <div className="whole-base-total-cell">
          <dt>Precious Metals / day</dt>
          <dd>{result.totals.gold.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</dd>
          <span className="whole-base-delta">{goldDelta === 'Same' ? `Same as ${compareLabel}` : `${goldDelta} vs ${compareLabel}`}</span>
        </div>
        <div className="whole-base-total-cell">
          <dt>EXP / day</dt>
          <dd>{Math.round(result.totals.exp).toLocaleString('en-US')}</dd>
          <span className="whole-base-delta">{expDelta === 'Same' ? `Same as ${compareLabel}` : `${expDelta} vs ${compareLabel}`}</span>
        </div>
        <div className="whole-base-total-cell">
          <dt>Combined value</dt>
          <dd>{combinedDailyValue(result).toLocaleString('en-US')}</dd>
          <span className="whole-base-delta">{totalDelta === 'Same' ? `Same as ${compareLabel}` : `${totalDelta} vs ${compareLabel}`}</span>
        </div>
      </dl>
      <RoomTable result={result} />
      <div className="whole-base-meta">
        <div className="whole-base-meta-row">
          <span className="whole-base-meta-label">Fixed support</span>
          <div className="whole-base-support-list">
            {result.supportPlacements.map((s) => (
              <span key={`${s.name}-${s.room}`} className="whole-base-support-tag">
                {s.name} <span className="whole-base-support-room">· {s.room}</span>
              </span>
            ))}
          </div>
        </div>
        <div className="whole-base-meta-row">
          <span className="whole-base-meta-label">Gummy in Trading Post</span>
          <span className="whole-base-meta-value">{result.gummyPlaced ? 'Yes' : 'No'}</span>
        </div>
      </div>
    </div>
  );
}

function StrategyComparison({ balanced, total }: { balanced: WholeBaseResult; total: WholeBaseResult }) {
  const rows = [
    {
      label: 'LMD / day',
      balanced: Math.round(balanced.totals.lmd).toLocaleString('en-US'),
      total: Math.round(total.totals.lmd).toLocaleString('en-US'),
      delta: formatDelta(total.totals.lmd - balanced.totals.lmd, 0),
    },
    {
      label: 'Precious Metals / day',
      balanced: balanced.totals.gold.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      total: total.totals.gold.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      delta: formatDelta(total.totals.gold - balanced.totals.gold, 1),
    },
    {
      label: 'EXP / day',
      balanced: Math.round(balanced.totals.exp).toLocaleString('en-US'),
      total: Math.round(total.totals.exp).toLocaleString('en-US'),
      delta: formatDelta(total.totals.exp - balanced.totals.exp, 0),
    },
    {
      label: 'Combined value',
      balanced: combinedDailyValue(balanced).toLocaleString('en-US'),
      total: combinedDailyValue(total).toLocaleString('en-US'),
      delta: formatDelta(combinedDailyValue(total) - combinedDailyValue(balanced), 0),
    },
  ];

  return (
    <section className="op-section" aria-labelledby="whole-base-compare-heading">
      <div className="whole-base-section-head">
        <h2 id="whole-base-compare-heading">Strategy Comparison</h2>
        <div className="whole-base-jump-links">
          <a href="#strategy-balanced" className="ghost btn-sm">Balanced</a>
          <a href="#strategy-total" className="ghost btn-sm">Total-Value</a>
        </div>
      </div>
      <div className="panel whole-base-compare-panel">
        <div className="whole-base-table-scroll">
          <table className="whole-base-room-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th className="whole-base-num">Balanced</th>
                <th className="whole-base-num">Total-Value</th>
                <th className="whole-base-num">Total − Balanced</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="whole-base-room-cell">{row.label}</td>
                  <td className="whole-base-num">{row.balanced}</td>
                  <td className="whole-base-num whole-base-val">{row.total}</td>
                  <td className="whole-base-num whole-base-unit">{row.delta}</td>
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
      <PageMeta title="Whole-Base Optimizer" description="A development-only whole-base optimizer." noindex />

      {/* PageHeader, not a bare <header>: its Back gets the page header's room under it
          (.page-header > .back-btn), and the links and run controls its actions row. */}
      <PageHeader
        back={{ href: '/base', label: 'Base' }}
        eyebrow="Rhodes Island // Base Layout · Alpha"
        title={<span className="whole-base-title-row">Whole-Base Optimizer <span className="whole-base-alpha-badge">Alpha</span></span>}
        sub="Alpha solver: computes a non-overlapping 2-4-3 staffing layout across both Trading Posts and all four Factories from one shared operator pool. Rankings and room assignments may change as solver rules are tuned."
        actions={<>
          <Link prefetch={false} href="/base" className="ghost btn-sm">
            Back to Base
          </Link>
          <Link prefetch={false} href="/optimizer" className="ghost btn-sm">
            Per-Room Optimizer
          </Link>
          {isLocal && (
            <div className="whole-base-run-group">
              <input
                type="password"
                className="text-input whole-base-passcode"
                placeholder="Dev passcode"
                aria-label="Dev passcode"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
              />
              <button type="button" className="primary btn-sm" onClick={runOptimizer} disabled={running}>
                {running ? 'Running…' : 'Run Optimizer'}
              </button>
            </div>
          )}
        </>}
      />

      <main>
        <section className="op-section" aria-label="Optimizer overview">
          <div className="whole-base-overview-grid">
            <div className="panel whole-base-overview-box">
              <p className="label-tag">Strategy 01</p>
              <h2 className="entity-title entity-title-xs whole-base-overview-title">Balanced Strategy</h2>
              <p className="whole-base-strategy-desc">
                Fills whichever resource (LMD, Precious Metals, or EXP) is furthest behind its single-room pace at each step, preventing one output from starving the others.
              </p>
            </div>
            <div className="panel whole-base-overview-box">
              <p className="label-tag">Strategy 02</p>
              <h2 className="entity-title entity-title-xs whole-base-overview-title">Total-Value Strategy</h2>
              <p className="whole-base-strategy-desc">
                Maximizes combined daily value (LMD + Precious Metals × 400 + EXP) by staffing Trading Posts, Gold Factories, then EXP Factories with the top remaining combo.
              </p>
            </div>
            <div className="panel whole-base-overview-box">
              <p className="label-tag">Pool &amp; Passcode</p>
              <h2 className="entity-title entity-title-xs whole-base-overview-title">Shared Roster Rules</h2>
              <p className="whole-base-strategy-desc">
                Evaluates the full operator pool with no double-booking. Cross-room enablers (Gnosis, Kirin R Yato, Rathalos S Noir Corne, Mulberry, Senshi) stay fixed; Gummy is tested both ways for Leto. Local runs require your dev passcode if configured.
              </p>
            </div>
          </div>
        </section>

        {loading && <div className="notice" role="status">Loading cached results…</div>}
        {error && !results && <div className="notice notice-danger" role="alert">{error}</div>}
        {error && results && <div className="notice notice-danger whole-base-inline-notice" role="alert">{error}</div>}

        {!loading && !results && !error && (
          <section className="op-section" aria-labelledby="whole-base-empty-heading">
            <div className="panel whole-base-empty">
              <p className="label-tag">Ready to compute</p>
              <h2 id="whole-base-empty-heading" className="entity-title entity-title-sm whole-base-empty-title">
                No cached whole-base layout yet
              </h2>
              <p className="whole-base-empty-copy">
                {isLocal
                  ? 'Run the optimizer locally to calculate and cache both Balanced and Total-Value 2-4-3 layouts. Enter your dev passcode above if one is configured, or leave it blank when running without a passcode.'
                  : 'Whole-base layouts are computed locally on the development server and served here from the local cache once generated.'}
              </p>
              <div className="whole-base-empty-actions">
                {isLocal && (
                  <button type="button" className="primary btn-sm" onClick={runOptimizer} disabled={running}>
                    {running ? 'Running…' : 'Run Optimizer'}
                  </button>
                )}
                <Link prefetch={false} href="/base" className="ghost btn-sm">
                  Open Base Planner
                </Link>
              </div>
            </div>
          </section>
        )}

        {results && (
          <>
            <p className="hint whole-base-timestamp">
              Last computed · {new Date(results.generatedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
            <StrategyComparison balanced={results.balanced} total={results.total} />
            <section id="strategy-balanced" className="op-section">
              <h2>Balanced Strategy</h2>
              <StrategyPanel
                title="Balanced across LMD, Precious Metals, and EXP"
                description="Fills whichever of the three resource types is furthest behind its own best-single-room pace at each step, so no single resource dominates the layout."
                result={results.balanced}
                compareTo={results.total}
                compareLabel="Total-Value"
              />
            </section>
            <section id="strategy-total" className="op-section">
              <h2>Total-Value Strategy</h2>
              <StrategyPanel
                title="Maximize combined value (LMD + Precious Metals × 400 + EXP)"
                description="Fills Trading Post, then Precious-Metal Factory, then Battle-Record Factory, repeating in that order, always taking the best available combo for the room being filled."
                result={results.total}
                compareTo={results.balanced}
                compareLabel="Balanced"
              />
            </section>
          </>
        )}
      </main>
    </>
  );
}