import { fetchAsset } from '@/lib/assets/assetRetry';
import { useEffect, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { useListImage } from '@/components/content/ListThumbnail';

import { LOCAL_STORY, storyReleaseUrl } from '@/lib/story/storyRelease';

let localArt: Promise<Set<string>> | undefined;
const directory = LOCAL_STORY ? '/local-terra-v2/episodes/' : storyReleaseUrl('story-map/episodes') + '/';
function thumbnails() {
  return localArt ??= fetchAsset(directory + 'index.json')
    .then(response => response.ok ? response.json() : [])
    .then(files => new Set<string>(files))
    .catch(() => new Set<string>());
}

// Native image lazy loading reaches several screens down a scrollable dialog.
// Wait for the shared 100px observer before assigning even a thumbnail URL.
export function EpisodeArt({ src, className, width = 480, height = 270 }: {
  src: string; className?: string; width?: number; height?: number;
}) {
  const { ready, ref } = useListImage(false);
  const filename = src.match(/\/([a-z0-9_-]+)\.png$/i)?.[1];
  const [available, setAvailable] = useState<Set<string>>();
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (ready && filename && !available) void thumbnails().then(setAvailable);
  }, [ready, filename, available]);
  const file = filename + '.webp';
  const local = filename && available?.has(file) && failed !== file;
  return <ContentImg ref={ref} className={className} width={width} height={height} alt=""
    src={!ready || (filename && !available) ? undefined : local ? directory + file : src}
    onError={local ? () => setFailed(file) : undefined} />;
}
