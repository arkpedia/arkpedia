import { useEffect, useRef, useState } from 'react';
import type { BattleplanData, CcbOverviewSummary, MatrixOverviewSummary } from '@/lib/ccb/types';
import BattleplanLoading from './BattleplanLoading';
import BattleplanWorkspace from './BattleplanWorkspace';

export default function BattleplanLoader({
  catalogueUrl,
  mode = 'ccb',
  ccbSummary,
  matrixSummary,
  onReady,
}: {
  catalogueUrl: string;
  /** Which of the catalogue's two modes the workspace shows. */
  mode?: 'ccb' | 'matrix';
  ccbSummary?: CcbOverviewSummary | null;
  matrixSummary?: MatrixOverviewSummary | null;
  /** Called once the loader takes over rendering (data loaded or fetch failed with Retry). */
  onReady?: () => void;
}) {
  const [data, setData] = useState<BattleplanData | null>(null);
  const [failed, setFailed] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(catalogueUrl, { signal: request.signal });
        if (!response.ok) throw new Error(`Catalogue responded with ${response.status}`);
        const catalogue = await response.json() as BattleplanData;
        setData(catalogue);
        setClaimed(true);
        onReadyRef.current?.();
      } catch {
        if (!request.signal.aborted) {
          setFailed(true);
          setClaimed(true);
          onReadyRef.current?.();
        }
      }
    }
    void load();
    return () => request.abort();
  }, [catalogueUrl, attempt]);

  if (data) return <BattleplanWorkspace {...data} mode={mode} />;
  if (onReady && !claimed) return null;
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
