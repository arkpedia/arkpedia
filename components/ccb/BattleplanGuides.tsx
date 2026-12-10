import { useEffect, useMemo, useState } from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { VideoCard } from '@/components/community/StreamCards';
import { buildYouTubeSearchUrl, type BattleplanVideoKind, type BattleplanVideoMatch } from '@/lib/ccb/videos';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CCB_TEXT } from './strings';
import styles from './BattleplanGuides.module.css';

type FilterKind = 'all' | BattleplanVideoKind;

export default function BattleplanGuides({
  stageId,
  mode,
  seasonNumber,
  seasonName,
  mapName,
  displayMapName,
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
  displayMapName?: string;
  stageCode?: string;
  isMainMap?: boolean;
  otherMapNames?: readonly string[];
  otherStageCodes?: readonly string[];
}) {
  const t = useSiteText(CCB_TEXT);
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
  const stageLabel = `${stageCode ? `${stageCode} ` : ''}${displayMapName ?? mapName}`;

  return (
    <section id="ccb-guides" className={`panel ${styles.section}`} aria-label={t('guides.sectionLabel')}>
      <div className={styles.head}>
        <h2 className="section-title">{t('guides.title')}</h2>
        <div className={styles.controls}>
          {videos.length > 0 && (
            <SegmentedControl<FilterKind>
              label={t('guides.filterLabel')}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('guides.filterAll', { count: videos.length }) },
                { value: 'guides', label: t('guides.filterGuides', { count: guideCount }) },
                { value: 'clears', label: t('guides.filterClears', { count: clearCount }) },
              ]}
            />
          )}
          <a className="ghost btn-sm" href={searchUrl} target="_blank" rel="noreferrer">
            {t('guides.searchYoutube')}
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
            ? t('guides.loading')
            : filter === 'guides' && videos.length > 0
              ? t('guides.emptyFilteredGuides', { stage: stageLabel })
              : filter === 'clears' && videos.length > 0
                ? t('guides.emptyFilteredClears', { stage: stageLabel })
                : t('guides.emptyAll', { stage: stageLabel })}
        </p>
      )}
    </section>
  );
}
