// Only the two pinned AVG archives offer anonymous CORS. Other hosts must
// still be able to paint a regular img without granting access to pixels.
export function portraitCors(src:string):'anonymous' | undefined {
  if (/^https:\/\/raw\.githubusercontent\.com\/(?:ArknightsAssets\/ArknightsAssets2|akgcc\/arkdata)\/[a-f0-9]{40}\/assets\/(?:dyn\/)?avg\/characters\/(?:\w+\/)?(?:avg|char)_/.test(src)) return 'anonymous';
}

const size = 128;
const scales = new Map<string, number>();
const poseKey = (src:string) => src.replace(/%23\d+(?=%24\d+\.png$)/, '');
export const cachedPortraitScale = (src:string) => scales.get(poseKey(src));

// A full-height silhouette can be just a tall ear or floating accessory.
// Measure contiguous opaque paint near the crown, not the bounds of hair,
// weapons or disconnected props. The standard head spans about a tenth
// of the canvas here. Keep the adjustment modest for uncertain outlines.
export function portraitScale(pixels:Uint8ClampedArray) {
  function span(row:number) {
    let run = 0, longest = 0;
    for (let x = 0; x < size; x++) {
      run = pixels[(row * size + x) * 4 + 3] >= 128 ? run + 1 : 0;
      longest = Math.max(run, longest);
    }
    return longest;
  }
  if (span(48) < 8 || span(80) < 4) return 1;
  const top = Array.from({ length:16 }, (_, y) => span(y));
  // Exclude broad brims, full-bleed backdrops and flat-topped objects.
  if (top[0] > 8 || Math.max(...top) > 24) return 1;
  const crown = top.slice(3, 8);
  if (Math.min(...crown) < 9) return 1;
  const width = crown.reduce((sum, value) => sum + value, 0) / crown.length;
  return Math.min(1, Math.max(.86, 12.5 / width));
}

export function measurePortrait(image:HTMLImageElement) {
  if (!image.crossOrigin || image.naturalWidth !== image.naturalHeight || image.naturalWidth < 1024) return;
  // Expressions share one body. Preserve the pose ($n), directory and
  // revision, and never cache a network failure or a refused canvas read.
  const pose = poseKey(image.src);
  const prior = scales.get(pose);
  if (prior !== undefined) return prior;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(image, 0, 0, size, size);
    const scale = portraitScale(context.getImageData(0, 0, size, size).data);
    scales.set(pose, scale);
    return scale;
  } catch {
    // A privacy-restricted canvas must not prevent displaying the image.
    return;
  }
}
