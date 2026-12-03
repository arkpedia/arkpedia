import { fetchAsset } from '../assets/githubRetry.mjs';

export type GameUiSpineSource = {
  node: number;
  atlasFile: string;
  atlasPage: string;
  skeletonFile: string;
  animation: string;
  skin: string;
  start: number;
  scale: number;
  timeScale: number;
  loop: boolean;
};

export type GameUiSpineText = { atlas: string; skeleton: string };

export function fetchGameUiSpineAssets(
  sources: GameUiSpineSource[], base: URL, signal: AbortSignal,
): Promise<GameUiSpineText[]> {
  const read = async (file: string) => {
    const result = await fetchAsset(new URL(file, base).href, { signal });
    if (!result.ok) throw new Error('Event Spine source unavailable');
    return result.text();
  };
  return Promise.all(sources.map(async ({ atlasFile, skeletonFile }) => {
    const [atlas, skeleton] = await Promise.all([read(atlasFile), read(skeletonFile)]);
    return { atlas, skeleton };
  }));
}
