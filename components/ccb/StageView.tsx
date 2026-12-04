import dynamic from 'next/dynamic';
import { useContext, useEffect, useMemo, useState } from 'react';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { ContentTablesContext, useContentUrl } from '@/lib/content/context';
import type { StageDetailData, StageRules } from '@/components/stages/StageDetailPanel';
import { CCB_TEXT as T } from './strings';

// The stage page's own panel: map, routes, enemies and the deployment bar. Loaded only when a reader opens it.
const StageDetailPanel = dynamic(() => import('@/components/stages/StageDetailPanel'), { ssr: false, loading: () => <p className="hint">{T.stageViewLoading}</p> });

/** The stage page's view of this battlefield, opened from the Stage card, under the ticked contracts' tile bans and
 *  enemy changes (`rules`). A stand-in until the stage simulator opens from here. */
export default function StageView({ slug, tileLegend, rules, note }: { slug: string; tileLegend: unknown; rules?: StageRules; note?: string }) {
  const contentUrl = useContentUrl();
  // This page is not a content page: the one table the panel reads comes with the catalogue.
  const inherited = useContext(ContentTablesContext);
  const tables = useMemo(() => ({ ...inherited, 'stage-tile-legend': tileLegend }), [inherited, tileLegend]);
  const [detail, setDetail] = useState<StageDetailData | null>(null);
  const [failed, setFailed] = useState(false);
  // The panel reads the clock for what is running today; this view opens in the browser only.
  const [now] = useState(() => Date.now());
  useEffect(() => {
    const controller = new AbortController();
    setDetail(null);
    setFailed(false);
    fetchAsset(contentUrl(`/stage-detail/${encodeURIComponent(slug)}.json`), { signal: controller.signal })
      .then(response => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data: StageDetailData) => { if (!controller.signal.aborted) setDetail(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [slug, contentUrl]);
  return <>
    {note && <p className="hint">{note}</p>}
    {detail ? <ContentTablesContext.Provider value={tables}><StageDetailPanel key={detail.stage.slug} {...detail} now={now} rules={rules} /></ContentTablesContext.Provider>
      : <p className="hint">{failed ? T.stageViewFailed : T.stageViewLoading}</p>}
  </>;
}
