import { useEffect, useMemo, useState } from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { VideoCard } from '@/components/community/StreamCards';
import { buildYouTubeSearchUrl, type BattleplanVideoKind, type BattleplanVideoMatch } from '@/lib/ccb/videos';
import styles from './BattleplanGuides.module.css';

type FilterKind = 'all' | BattleplanVideoKind;

export default function BattleplanGuides({
  stageId,
  mode,
  seasonNumber,
  seasonName,
  mapName,
  stageCode,
  isMainMap,
  otherMapNames,
  otherStageCodes,
}: {
  stageId: string;
  mode: 'ccb' | 'matrix';
  seasonNumber: number;
  seasonName: string;
  mapName: string;
  stageCode?: string;
  isMainMap?: boolean;
  otherMapNames?: readonly string[];
  otherStageCodes?: readonly string[];
}) {
  const [videos, setVideos] = useState<BattleplanVideoMatch[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [filter, setFilter] = useState<FilterKind>('all');
  const otherMapsParam = otherMapNames?.filter(Boolean).join('|') ?? '';
  const otherCodesParam = otherStageCodes?.filter(Boolean).join('|') ?? '';

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setVideos([]);
    setFilter('all');
    const params = new URLSearchParams({
      stageId,
      mode,
      season: String(seasonNumber),
      seasonName,
      map: mapName,
      ...(stageCode ? { code: stageCode } : {}),
      ...(isMainMap !== undefined ? { main: isMainMap ? '1' : '0' } : {}),
      ...(otherMapsParam ? { otherMaps: otherMapsParam } : {}),
      ...(otherCodesParam ? { otherCodes: otherCodesParam } : {}),
    });

    fetch(`/api/ccb/videos?${params.toString()}`, { signal: controller.signal })
      .then(response => (response.ok ? response.json() as Promise<{ videos?: BattleplanVideoMatch[] }> : { videos: [] }))
      .then(data => {
        if (controller.signal.aborted) return;
        setVideos(Array.isArray(data.videos) ? data.videos : []);
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setVideos([]);
          setStatus('ready');
        }
      });

    return () => controller.abort();
  }, [stageId, mode, seasonNumber, seasonName, mapName, stageCode, isMainMap, otherMapsParam, otherCodesParam]);

  const guideCount = useMemo(() => videos.filter(item => item.kind === 'guides').length, [videos]);
  const clearCount = useMemo(() => videos.filter(item => item.kind === 'clears').length, [videos]);
  const visible = useMemo(
    () => (filter === 'all' ? videos : videos.filter(item => item.kind === filter)),
    [videos, filter],
  );
  const searchUrl = useMemo(
    () => buildYouTubeSearchUrl({ mode, seasonNumber, seasonName, mapName, stageCode }),
    [mode, seasonNumber, seasonName, mapName, stageCode],
  );

  return (
    <section id="ccb-guides" className={`panel ${styles.section}`} aria-label="Guides and clears">
      <div className={styles.head}>
        <h2 className="section-title">Guides &amp; Clears</h2>
        <div className={styles.controls}>
          {videos.length > 0 && (
            <SegmentedControl<FilterKind>
              label="Filter guides and clears"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `All (${videos.length})` },
                { value: 'guides', label: `Guides (${guideCount})` },
                { value: 'clears', label: `Clears (${clearCount})` },
              ]}
            />
          )}
          <a className="ghost btn-sm" href={searchUrl} target="_blank" rel="noreferrer">
            Search YouTube ↗
          </a>
        </div>
      </div>

      {visible.length > 0 ? (
        <div className="video-grid">
          {visible.map(item => (
            <VideoCard key={item.video.videoId} v={item.video} relevanceLabel={item.relevanceLabel} />
          ))}
        </div>
      ) : (
        <p className={styles.empty}>
          {status === 'loading'
            ? 'Loading creator guides and clears…'
            : filter !== 'all' && videos.length > 0
              ? `No ${filter} matched for ${stageCode ? `${stageCode} ` : ''}${mapName} yet. Switch to All or search YouTube directly.`
              : `No indexed creator videos matched ${stageCode ? `${stageCode} ` : ''}${mapName} yet. Use Search YouTube above to browse clears and guides.`}
        </p>
      )}
    </section>
  );
}
