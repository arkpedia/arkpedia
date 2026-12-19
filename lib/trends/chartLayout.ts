export type ChartPoint = { name: string; x: number; y: number; label?: string };
type LabelSide = 'right' | 'left' | 'above' | 'below';
type Rectangle = { left: number; top: number; right: number; bottom: number };

function overlaps(a: Rectangle, b: Rectangle) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/** Keep chart coordinates exact and leave crowded operators reachable with the keyboard or table. */
export function placePortraits(
  points: ChartPoint[], width: number, height: number, gutter: number, size: number, pinned?: ReadonlySet<string>, limit = Infinity,
) {
  const half = size / 2;
  const icons: Rectangle[] = [];
  const visible: { point: ChartPoint; x: number; y: number }[] = [];
  const ordered = pinned?.size
    ? [...points.filter(point => pinned.has(point.name)), ...points.filter(point => !pinned.has(point.name))]
    : points;
  for (const point of ordered) {
    // Count only portraits that actually fit. Pins always take precedence.
    if (visible.length >= limit && !pinned?.has(point.name)) break;
    const x = gutter + point.x * (width - gutter);
    const y = (1 - point.y) * height;
    const icon = { left: x - half, right: x + half, top: y - half, bottom: y + half };
    if (!pinned?.has(point.name) && icons.some(other => overlaps(other, icon))) continue;
    icons.push(icon);
    visible.push({ point, x, y });
  }

  const rectangles: Rectangle[] = [];
  const placements = new Map<string, LabelSide | null>();
  for (const { point, x, y } of visible) {
    const labelWidth = Math.min(172, [...(point.label ?? point.name)].length * 6.6 + 10);
    const left = x - labelWidth / 2;
    const side = half + 5;
    const candidates: [LabelSide, number, number][] = [
      ['right', x + side, y - 8], ['left', x - side - labelWidth, y - 8],
      ['above', left, y - side - 16], ['below', left, y + side],
    ];
    const label = candidates.find(([, x, y]) => {
      const box = { left: x, right: x + labelWidth, top: y, bottom: y + 16 };
      if (box.left < gutter || box.right > width || box.top < 0 || box.bottom > height ||
        icons.some(icon => overlaps(icon, box)) || rectangles.some(other => overlaps(other, box))) return false;
      rectangles.push(box);
      return true;
    });
    placements.set(point.name, label?.[0] ?? null);
  }
  return placements;
}
