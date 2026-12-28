export const qualities = ['auto', 'low', 'high', 'ultra'] as const;
export const animations = ['auto', 'off', 'low', 'high', 'ultra'] as const;
export interface TerraSettings {
  quality: typeof qualities[number];
  animation: typeof animations[number];
}
export interface TerraDevice {
  compact: boolean;
  limited: boolean;
  reduced: boolean;
  saver: boolean;
  slow: boolean;
}

export function readTerraSettings(quality: string | null, animation: string | null, paused: boolean): TerraSettings {
  return {
    quality: quality === 'low' || quality === 'high' || quality === 'ultra' ? quality : 'auto',
    animation: animation === 'ultra' || animation === 'high' || animation === 'low' || animation === 'off' || animation === 'auto'
      ? animation : paused ? 'off' : 'auto',
  };
}

// Budget raster detail and animation independently. A low resolution map
// can still animate, and pausing never changes the underlying artwork.
export function terraBudget({ quality, animation }: TerraSettings, device: TerraDevice) {
  const { compact, limited, reduced, saver, slow } = device;
  const paused = reduced || saver || (limited && animation === 'auto') || animation === 'off';
  // Browser hardware estimates may be rounded down for privacy. Explicit
  // Ultra can override them, but never the user's motion or data limits.
  const all = animation === 'ultra' && !paused && !slow;
  const light = slow || limited || animation === 'low';
  const meshes = all ? Infinity : paused || light ? 0 : animation === 'high' ? (compact ? 4 : 8) : (compact ? 1 : 3);
  return {
    all,
    // On slow links Auto uses the same decode queue as a low-memory
    // device. Still sharpen the selected site and honor explicit High.
    limited: (limited && (quality !== 'ultra' || slow)) || saver || quality === 'low' ||
      (slow && quality !== 'high'),
    // A manual increase on a small device sharpens sooner but keeps the
    // same memory and parallel decode caps as Auto.
    quality: saver ? 'low' as const : slow && quality === 'ultra' ? 'auto' as const : quality,
    meshes,
    accents: all ? Infinity : paused ? 0 : light ? 6 : animation === 'high' ? 24 : 16,
  };
}
export type TerraBudget = ReturnType<typeof terraBudget>;
