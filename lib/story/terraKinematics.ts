import preview from './terraPreviews.json';
import type { RigidPart } from './terraOrbit';

// Shared by both renderers and the inspector's visibility test. Build the
// rigid transform once per frame, without changing buffers or camera fit.
export const TRAIN_RATE = .52;

export function movingPart(effects: string, map: boolean, part?: RigidPart) {
  const train = effects.includes('train');
  if (!part && !train && !effects.includes('gear')) return;
  const frame = map ? preview.kinematics.map : preview.kinematics.orbit;
  const [x, y, z] = part?.axis ?? frame.axle;
  const translate = train || (x === 0 && y === 0 && z === 0);
  const [u, v, h = 0] = part?.point ?? (train ? frame.travel : frame.pivot);
  const rate = part?.rate ?? (train ? TRAIN_RATE : .74);
  const amplitude = part?.amplitude ?? 0;
  const matrix = new Float32Array(16);
  matrix[0] = matrix[5] = matrix[10] = matrix[15] = 1;
  return (seconds: number) => {
    const t = Math.max(0, seconds) * rate;
    if (translate) {
      const s = Math.sin(t);
      matrix[12] = u * s;
      matrix[13] = v * s;
      matrix[14] = h ? h * s : 0;
    } else {
      // Rodrigues rotation around the artist's axle, oscillating for
      // hinged parts. Subtract the rotated pivot to keep the hub fixed.
      const angle = amplitude ? amplitude * Math.sin(t) : t;
      const c = Math.cos(angle), s = Math.sin(angle), d = 1 - c;
      matrix[0] = c + x * x * d;
      matrix[1] = y * x * d + z * s;
      matrix[2] = z * x * d - y * s;
      matrix[4] = x * y * d - z * s;
      matrix[5] = c + y * y * d;
      matrix[6] = z * y * d + x * s;
      matrix[8] = x * z * d + y * s;
      matrix[9] = y * z * d - x * s;
      matrix[10] = c + z * z * d;
      matrix[12] = u - (matrix[0] * u + matrix[4] * v + matrix[8] * h);
      matrix[13] = v - (matrix[1] * u + matrix[5] * v + matrix[9] * h);
      matrix[14] = h - (matrix[2] * u + matrix[6] * v + matrix[10] * h);
    }
    return matrix;
  };
}
