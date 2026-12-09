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

function RoomTable({ result }: { result: WholeBaseResult }) {
  const t = useSiteText(BASE_LAB_TEXT);
  return (
    <table className="optimizer-options-table whole-base-room-table">
      <thead>
        <tr>
          <th>{t('whole.room')}</th>
          <th>{t('whole.operators')}</th>
          <th>{t('whole.value')}</th>
        </tr>
      </thead>
      <tbody>
        {result.rooms.map((room) => (
          <tr key={room.label}>
            <td>{room.label}</td>
            <td className="optimizer-options-filler">{room.operators.length > 0 ? room.operators.join(', ') : t('whole.empty')}</td>
            <td>
              {room.value.toFixed(UNIT_DECIMALS[room.unit] ?? 1)} {room.unit}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StrategyPanel({ title, description, result }: { title: string; description: string; result: WholeBaseResult }) {
  const t = useSiteText(BASE_LAB_TEXT);
  return (
    <div className="optimizer-group whole-base-strategy">
      <div className="optimizer-group-header">
        <span className="optimizer-core">{title}</span>
      </div>
      <p className="sub">{description}</p>
      <RoomTable result={result} />
      <p className="sub whole-base-totals">
        {t('whole.totals', { lmd: result.totals.lmd.toFixed(0), gold: result.totals.gold.toFixed(1), exp: result.totals.exp.toFixed(0) })}
      </p>
      <p className="sub">
        {t('whole.support', { list: result.supportPlacements.map((s) => t('whole.supportItem', { name: s.name, room: s.room })).join(', ') })}
      </p>
      <p className="sub">{result.gummyPlaced ? t('whole.gummyYes') : t('whole.gummyNo')}</p>
    </div>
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
        eyebrow={t('lab.eyebrow')}
        title={t('whole.title')}
        sub={t('whole.sub')}
        actions={<>
          <Link prefetch={false} href="/optimizer" className="ghost">
            {t('whole.perRoom')}
          </Link>
          {isLocal && (
            <>
              <input
                type="password"
                placeholder={t('lab.passcode')}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                style={{ marginLeft: 'auto' }}
              />
              <button type="button" className="primary" onClick={runOptimizer} disabled={running}>
                {running ? t('lab.running') : t('lab.run')}
              </button>
            </>
          )}
        </>}
      />

      <main className="main-wide">
        {loading && <p>{t('lab.loading')}</p>}
        {error && !results && <p className="sub">{error}</p>}
        {results && (
          <>
            <p className="sub">{t('lab.lastComputed', { date: new Date(results.generatedAt).toLocaleString() })}</p>
            <section>
              <h2>{t('whole.balanced')}</h2>
              <StrategyPanel
                title={t('whole.balancedTitle')}
                description={t('whole.balancedText')}
                result={results.balanced}
              />
            </section>
            <section>
              <h2>{t('whole.total')}</h2>
              <StrategyPanel
                title={t('whole.totalTitle')}
                description={t('whole.totalText')}
                result={results.total}
              />
            </section>
          </>
        )}
      </main>
    </>
  );
}