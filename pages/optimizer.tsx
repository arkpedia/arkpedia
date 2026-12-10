import { useEffect, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import { devOnlyStaticProps } from '@/lib/dev/devOnly';
import { BASE_LAB_TEXT } from '@/components/base/labStrings';
import { useSiteText } from '@/lib/i18n/useSiteText';

export const getStaticProps = devOnlyStaticProps;

interface TpResult {
  combo: string[];
  effectiveProductivity: number | null;
  effectiveLimit: number | null;
  dailyGold: number;
  dailyLmd: number;
}
interface FactoryResult {
  combo: string[];
  effectiveProductivity: number;
  dailyOutput: number;
}
interface TpOption {
  fillers: string[];
  score: number;
  example: TpResult;
}
interface TpGroup {
  core: string[];
  options: TpOption[];
}
interface FactoryOption {
  fillers: string[];
  score: number;
  example: FactoryResult;
}
interface FactoryGroup {
  core: string[];
  options: FactoryOption[];
}
interface OptimizerResults {
  generatedAt: string;
  tradingPostLmd: TpGroup[];
  factoryExp: FactoryGroup[];
  factoryGold: FactoryGroup[];
}

const PAGE_SIZE = 10;
const OPTIONS_PREVIEW = 5;

function Pager({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  const t = useSiteText(BASE_LAB_TEXT);
  if (totalPages <= 1) return null;
  return (
    <div className="optimizer-pager">
      <button type="button" className="ghost" onClick={() => onPage(0)} disabled={page === 0}>
        {t('optimizer.first')}
      </button>
      <button type="button" className="ghost" onClick={() => onPage(page - 1)} disabled={page === 0}>
        {t('optimizer.prev')}
      </button>
      <span className="optimizer-pager-status">
        {t('optimizer.page', { page: page + 1, total: totalPages })}
      </span>
      <button type="button" className="ghost" onClick={() => onPage(page + 1)} disabled={page >= totalPages - 1}>
        {t('optimizer.next')}
      </button>
      <button type="button" className="ghost" onClick={() => onPage(totalPages - 1)} disabled={page >= totalPages - 1}>
        {t('optimizer.last')}
      </button>
    </div>
  );
}

function TpGroupCard({ rank, group }: { key?: string | number; rank: number; group: TpGroup }) {
  const t = useSiteText(BASE_LAB_TEXT);
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? group.options : group.options.slice(0, OPTIONS_PREVIEW);
  const hasCore = group.core.length > 0;
  return (
    <div className="optimizer-group">
      <div className="optimizer-group-header">
        <span className="optimizer-group-rank">{t('optimizer.rank', { rank })}</span>
        <span className="optimizer-core">{hasCore ? group.core.join(', ') : t('optimizer.noCore')}</span>
      </div>
      <table className="optimizer-options-table">
        <tbody>
          {shown.map((opt, i) => (
            <tr key={i}>
              <td className="optimizer-options-filler">
                {opt.fillers.length > 0 ? t('optimizer.fillers', { names: opt.fillers.join(', ') }) : hasCore ? t('optimizer.coreAlone') : t('optimizer.standalone')}
              </td>
              <td>
                {opt.example.effectiveProductivity !== null
                  ? `${(opt.example.effectiveProductivity * 100).toFixed(1)}%`
                  : t('optimizer.pepe')}
              </td>
              <td>{opt.example.effectiveLimit ?? '—'}</td>
              <td>{opt.example.dailyGold.toFixed(1)}</td>
              <td>{opt.example.dailyLmd.toFixed(0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {group.options.length > OPTIONS_PREVIEW && (
        <button type="button" className="ghost optimizer-expand" onClick={() => setExpanded(!expanded)}>
          {expanded ? t('optimizer.fewer') : t('optimizer.showAll', { count: group.options.length })}
        </button>
      )}
    </div>
  );
}

function FactoryGroupCard({ rank, group, scaleExp }: { key?: string | number; rank: number; group: FactoryGroup; scaleExp: boolean }) {
  const t = useSiteText(BASE_LAB_TEXT);
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? group.options : group.options.slice(0, OPTIONS_PREVIEW);
  const hasCore = group.core.length > 0;
  return (
    <div className="optimizer-group">
      <div className="optimizer-group-header">
        <span className="optimizer-group-rank">{t('optimizer.rank', { rank })}</span>
        <span className="optimizer-core">{hasCore ? group.core.join(', ') : t('optimizer.noCore')}</span>
      </div>
      <table className="optimizer-options-table">
        <tbody>
          {shown.map((opt, i) => (
            <tr key={i}>
              <td className="optimizer-options-filler">
                {opt.fillers.length > 0 ? t('optimizer.fillers', { names: opt.fillers.join(', ') }) : hasCore ? t('optimizer.coreAlone') : t('optimizer.standalone')}
              </td>
              <td>{(opt.example.effectiveProductivity * 100).toFixed(1)}%</td>
              <td>{scaleExp ? (opt.example.dailyOutput * 1000).toFixed(0) : opt.example.dailyOutput.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {group.options.length > OPTIONS_PREVIEW && (
        <button type="button" className="ghost optimizer-expand" onClick={() => setExpanded(!expanded)}>
          {expanded ? t('optimizer.fewer') : t('optimizer.showAll', { count: group.options.length })}
        </button>
      )}
    </div>
  );
}

export default function OptimizerPage() {
  const t = useSiteText(BASE_LAB_TEXT);
  const [results, setResults] = useState<OptimizerResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLocal, setIsLocal] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [tpPage, setTpPage] = useState(0);
  const [expPage, setExpPage] = useState(0);
  const [goldPage, setGoldPage] = useState(0);

  useEffect(() => {
    setIsLocal(window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    loadCachedResults();
  }, []);

  async function loadCachedResults() {
    setLoading(true);
    try {
      const res = await fetch('/api/dev/optimizer-results');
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
      const res = await fetch('/api/dev/run-optimizer', { method: 'POST', headers: { 'x-dev-passcode': passcode } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResults(data.results);
      setTpPage(0);
      setExpPage(0);
      setGoldPage(0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <PageMeta title={t('optimizer.title')} description={t('optimizer.description')} noindex />

      {/* PageHeader, not a bare <header>: its Back gets the page header's room under it
          (.page-header > .back-btn), and the run controls its actions row. */}
      <PageHeader
        back={{ href: '/base', label: t('lab.back') }}
        eyebrow={t('lab.eyebrow')}
        title={t('optimizer.title')}
        sub={t('optimizer.sub')}
        actions={isLocal ? (
          // The whole-base optimizer's run controls: the site's text input, one control height.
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
              {running ? t('lab.running') : t('lab.run')}
            </button>
          </div>
        ) : undefined}
      />

      <main className="main-wide">
        {/* The whole-base optimizer's notices: a status while loading, the API's message when there is nothing yet. */}
        {loading && <div className="notice" role="status">{t('lab.loading')}</div>}
        {error && !results && <div className="notice" role="status">{error}</div>}
        {results && (
          <ResultsDisplay
            results={results}
            tpPage={tpPage}
            setTpPage={setTpPage}
            expPage={expPage}
            setExpPage={setExpPage}
            goldPage={goldPage}
            setGoldPage={setGoldPage}
          />
        )}
      </main>
    </>
  );
}

function ResultsDisplay({
  results,
  tpPage,
  setTpPage,
  expPage,
  setExpPage,
  goldPage,
  setGoldPage,
}: {
  results: OptimizerResults;
  tpPage: number;
  setTpPage: (p: number) => void;
  expPage: number;
  setExpPage: (p: number) => void;
  goldPage: number;
  setGoldPage: (p: number) => void;
}) {
  const t = useSiteText(BASE_LAB_TEXT);
  return (
    <>
      <p className="sub">{t('lab.lastComputed', { date: new Date(results.generatedAt).toLocaleString() })}</p>

      <section>
        <h2>{t('optimizer.tradingPost')}</h2>
        <p className="sub">{t('optimizer.groups', { count: results.tradingPostLmd.length })}</p>
        {results.tradingPostLmd.slice(tpPage * PAGE_SIZE, tpPage * PAGE_SIZE + PAGE_SIZE).map((group, i) => (
          <TpGroupCard key={tpPage * PAGE_SIZE + i} rank={tpPage * PAGE_SIZE + i + 1} group={group} />
        ))}
        <Pager page={tpPage} totalPages={Math.ceil(results.tradingPostLmd.length / PAGE_SIZE)} onPage={setTpPage} />
      </section>

      <section>
        <h2>{t('optimizer.exp')}</h2>
        <p className="sub">{t('optimizer.groups', { count: results.factoryExp.length })}</p>
        {results.factoryExp.slice(expPage * PAGE_SIZE, expPage * PAGE_SIZE + PAGE_SIZE).map((group, i) => (
          <FactoryGroupCard key={expPage * PAGE_SIZE + i} rank={expPage * PAGE_SIZE + i + 1} group={group} scaleExp />
        ))}
        <Pager page={expPage} totalPages={Math.ceil(results.factoryExp.length / PAGE_SIZE)} onPage={setExpPage} />
      </section>

      <section>
        <h2>{t('optimizer.gold')}</h2>
        <p className="sub">{t('optimizer.groups', { count: results.factoryGold.length })}</p>
        {results.factoryGold.slice(goldPage * PAGE_SIZE, goldPage * PAGE_SIZE + PAGE_SIZE).map((group, i) => (
          <FactoryGroupCard key={goldPage * PAGE_SIZE + i} rank={goldPage * PAGE_SIZE + i + 1} group={group} scaleExp={false} />
        ))}
        <Pager page={goldPage} totalPages={Math.ceil(results.factoryGold.length / PAGE_SIZE)} onPage={setGoldPage} />
      </section>
    </>
  );
}