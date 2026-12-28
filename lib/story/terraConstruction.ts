// Follow the city pass in terraIntroRender. Here the input is the transparent,
// already projected regional sheet, so derive the wire from its silhouette
// and internal edges instead of downloading the inspection meshes.
const stagger = 252;
const shortest = 540;
const longest = 756;
export const returnDuration = 400;
const duration = stagger + longest;
const rise = .64;
const finish = .394;
const scanCentre = .233;
const smooth = (v: number) => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);

export function constructionStep(progress: number, opening: boolean, elapsed: number, period = duration) {
  const step = Math.min(64, Math.max(0, elapsed)) / period;
  return opening ? Math.min(1, progress + step) : Math.max(0, progress - step);
}

// FNV-1a on the landmark id keeps the timing independent of tile order,
// viewport membership and whether the same clock is advancing or rewinding.
function sample(id: string, range: number) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  return Math.round((hash >>> 0) / 0xffffffff * range * 100) / 100;
}

// Separate seeds vary the sweep speed independently of arrival. No site
// needs its finish clipped to the shared deadline, even at maximum delay.
export function constructionTiming(id: string) {
  return { delay: sample(id, stagger), span: shortest + sample('scan:' + id, longest - shortest) };
}

export function constructionProgress(progress: number, { delay, span }: ReturnType<typeof constructionTiming>) {
  return Math.max(0, Math.min(1, (progress * duration - delay) / span));
}

// Invert the row equation in constructionFrame at the bright scan line.
// Its height reaches the roof as the last rows fill in and settle.
export function constructionHeight(progress: number) {
  return Math.max(0, Math.min(1, (progress * (rise + finish) - scanCentre) / rise));
}

// Keep the orbit turning in the same direction as the scan. A cubic
// Hermite curve carries the incoming angular velocity into the return
// and eases the extra rotation to zero at the ground. The slow rotation
// underneath continues uninterrupted.
export function constructionOrbit(phase: number, returning: number, span: number) {
  const t = returning;
  const height = constructionHeight(phase) * (1 - smooth(t));
  const turn = 144 * phase + 36 * smooth(t) + 144 * returnDuration / span * t * (1 - t) ** 2;
  return { height, turn, glow: smooth(phase / .16) * (1 - smooth(t)) };
}

// A keyed tile keeps its phase when direction reverses. A late-mounted
// selection cursor samples the last painted frame immediately, then updates
// synchronously with the canvas without scheduling a second animation.
export function constructionLift(id: string) {
  let progress = 0, descent = 0;
  let paint: ((phase: number, returning: number) => void) | undefined;
  return {
    id,
    update(phase: number, returning = 0) {
      progress = phase;
      descent = returning;
      paint?.(progress, descent);
    },
    observe(draw: (phase: number, returning: number) => void) {
      paint = draw;
      draw(progress, descent);
      return () => { if (paint === draw) paint = undefined; };
    },
  };
}

export type ConstructionLift = ReturnType<typeof constructionLift>;

export function constructionFrame(source: Uint8ClampedArray, size: number) {
  const edges = new Float32Array(size * size);
  const stride = size * 4;
  let top = size, bottom = -1;
  const contrast = (i: number, j: number) => Math.max(Math.abs(source[i + 3] - source[j + 3]),
    Math.abs(source[i] - source[j]), Math.abs(source[i + 1] - source[j + 1]), Math.abs(source[i + 2] - source[j + 2]));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * stride + x * 4;
      if (!source[i + 3]) continue;
      top = Math.min(top, y);
      bottom = y;
      const edge = !x || !y || x === size - 1 || y === size - 1 ? 255 :
        Math.max(contrast(i - 4, i + 4), contrast(i - stride, i + stride));
      edges[i / 4] = smooth(edge / 90);
    }
  }

  // Both directions sample exactly the same function of height and time.
  // Only the frontier changes colour. Copy completed rows as a block.
  return (pixels: Uint8ClampedArray, progress: number) => {
    if (progress <= 0) { pixels.fill(0); return; }
    if (progress >= 1) { pixels.set(source); return; }
    const phase = progress * (rise + finish);
    for (let y = top; y <= bottom; y++) {
      const front = phase - rise * (bottom - y) / Math.max(1, bottom - top);
      const start = y * stride;
      if (front < 0) { pixels.fill(0, start, start + stride); continue; }
      if (front >= finish) {
        pixels.set(source.subarray(start), start);
        break;
      }
      const build = smooth((front - .22) / (finish - .22));
      const scan = 1 - smooth(Math.abs(front - scanCentre) / .039);
      const light = .56 * (1 - smooth(front / .07)) + .64 * scan;
      const ribs = .09 * (1 + Math.cos(y * 1.91));
      const opacity = (1 - .52 * (1 - Math.max(build, scan)));
      const edgeOpacity = .5 * (1 - Math.max(build, scan));
      for (let i = start; i < start + stride; i += 4) {
        if (!source[i + 3]) continue;
        const edge = edges[i / 4], wire = edge * .73 + ribs;
        const ink = 255 * (1 - build);
        pixels[i] = source[i] * build + ink * (.023 + .13 * wire + .73 * light);
        pixels[i + 1] = source[i + 1] * build + ink * (.265 + .58 * wire + light);
        pixels[i + 2] = source[i + 2] * build + ink * (.31 + .63 * wire + .95 * light);
        pixels[i + 3] = source[i + 3] * (opacity + edgeOpacity * edge);
      }
    }
  };
}
