import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import type { BattleplanData, CcbOverviewSummary, MatrixOverviewSummary } from '@/lib/ccb/types';
import BattleplanLoading from './BattleplanLoading';

// Keep the interactive calculator out of the Worker and the archive out of Next's HTML props.
const BattleplanWorkspace = dynamic(() => import('./BattleplanWorkspace'), {
  ssr: false,
  loading: () => <BattleplanLoading />,
});

const MatrixWorkspace = dynamic(() => import('./BattleplanWorkspace'), {
  ssr: false,
  loading: () => <BattleplanLoading mode="matrix" />,
});

export default function BattleplanLoader({
  catalogueUrl,
  mode = 'ccb',
  ccbSummary,
  matrixSummary,
}: {
  catalogueUrl: string;
  /** Which of the catalogue's two modes the workspace shows. */
  mode?: 'ccb' | 'matrix';
  ccbSummary?: CcbOverviewSummary | null;
  matrixSummary?: MatrixOverviewSummary | null;
}) {
  const [data, setData] = useState<BattleplanData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(catalogueUrl, { signal: request.signal });
        if (!response.ok) throw new Error(`Catalogue responded with ${response.status}`);
        const catalogue = await response.json() as BattleplanData;
        setData(catalogue);
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => request.abort();
  }, [catalogueUrl, attempt]);

  if (data) {
    const Workspace = mode === 'matrix' ? MatrixWorkspace : BattleplanWorkspace;
    return <Workspace {...data} mode={mode} />;
  }
  return <BattleplanLoading
    mode={mode}
    ccbSummary={ccbSummary}
    matrixSummary={matrixSummary}
    retry={failed ? () => {
      setFailed(false);
      setAttempt(previous => previous + 1);
    } : undefined}
  />;
}
