import dynamic from 'next/dynamic';
import { useContext, useEffect, useMemo, useState } from 'react';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { ContentTablesContext, useContentUrl } from '@/lib/content/context';
import type { StageDetailData, StageRules } from '@/components/stages/StageDetailPanel';
import { STAGES_TEXT } from '@/components/stages/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CCB_TEXT } from './strings';

function StageLoadingHint() {
  const t = useSiteText(CCB_TEXT);
  return <p className="hint" data-stage-loading>{t('stage.viewLoading')}</p>;
}

// The stage page's own panel: map, routes, enemies and the deployment bar. Loaded only when a reader opens it.
const StageDetailPanel = dynamic(() => import('@/components/stages/StageDetailPanel'), { ssr: false, loading: () => <StageLoadingHint /> });

const stageDetailCache = new Map<string, Promise<StageDetailData>>();
const stageDetailResolved = new Map<string, StageDetailData>();

function loadStageDetail(url: string): Promise<StageDetailData> {
  const existing = stageDetailCache.get(url);
  if (existing) return existing;
  const promise = fetchAsset(url)
    .then(response => (response.ok ? response.json() as Promise<StageDetailData> : Promise.reject(new Error(String(response.status)))))
    .then(data => {
      stageDetailResolved.set(url, data);
      return data;
    })
    .catch(error => {
      stageDetailCache.delete(url);
      throw error;
    });
  stageDetailCache.set(url, promise);
  return promise;
}

/** The stage page's view of this battlefield, rendered inline in the Stage panel or in the wide dialog,
 *  under the ticked contracts' tile bans and enemy changes (`rules`). */
export default function StageView({ slug, tileLegend, rules, note, embedded = false, prepare }: {
  slug: string; tileLegend: unknown; rules?: StageRules; note?: string; embedded?: boolean;
  prepare?: (detail: StageDetailData) => { data: StageDetailData; note?: string };
}) {
  const t = useSiteText(CCB_TEXT);
  const stageText = useSiteText(STAGES_TEXT);
  const contentUrl = useContentUrl();
  const url = contentUrl(`/stage-detail/${encodeURIComponent(slug)}.json`);
  // This page is not a content page: the one table the panel reads comes with the catalogue.
  const inherited = useContext(ContentTablesContext);
  const tables = useMemo(() => ({ ...inherited, 'stage-tile-legend': tileLegend }), [inherited, tileLegend]);
  const [detail, setDetail] = useState<StageDetailData | null>(() => stageDetailResolved.get(url) ?? null);
  /* 'missing' when the file answered 404 (no stage view is published for this battlefield);
     'error' when it did not arrive, which Try again fetches once more. */
  const [failed, setFailed] = useState<'missing' | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The panel reads the clock for what is running today; this view opens in the browser only.
  const [now] = useState(() => Date.now());
  useEffect(() => {
    let active = true;
    const cached = stageDetailResolved.get(url);
    if (cached) {
      setDetail(cached);
      setFailed(null);
      return () => { active = false; };
    }
    setDetail(null);
    setFailed(null);
    loadStageDetail(url)
      .then((data: StageDetailData) => { if (active) setDetail(data); })
      .catch((error: unknown) => { if (active) setFailed(error instanceof Error && error.message === '404' ? 'missing' : 'error'); });
    return () => { active = false; };
  }, [url, attempt]);
  // Callers can adapt the cached, immutable stage to their current run.
  const view = useMemo(() => detail && prepare?.(detail), [detail, prepare]);
  return <>
    {note && <p className="hint">{note}</p>}
    {detail ? <ContentTablesContext.Provider value={tables}><StageDetailPanel key={detail.stage.slug} {...(view?.data ?? detail)} now={now} rules={rules} embedded={embedded} /></ContentTablesContext.Provider>
      : failed === 'error'
        ? <div className="notice notice-danger stage-load-error" role="alert">
            <p>{stageText('browse.failed')}</p>
            <button type="button" className="ghost btn-sm" onClick={() => setAttempt(n => n + 1)}>{t('retry')}</button>
          </div>
        : failed === 'missing' ? <p className="hint">{t('stage.viewFailed')}</p> : <StageLoadingHint />}
    {view?.note && <p className="hint">{view.note}</p>}
  </>;
}
