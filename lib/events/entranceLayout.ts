type Size = { width: number; height: number };
type Frame = Size & { left: number; top: number };

/** Match the centered cover image and express its clip in the stage's coordinates. */
export function coverEntranceDock(canvas: Frame, hero: Frame, stage: Size) {
  const scale = Math.max(hero.width / canvas.width, hero.height / canvas.height);
  const width = hero.width / scale;
  const height = hero.height / scale;
  const left = canvas.left + (canvas.width - width) / 2;
  const top = canvas.top + (canvas.height - height) / 2;
  return {
    x: hero.left - left * scale,
    y: hero.top - top * scale,
    scale,
    clip: [top, stage.width - left - width, stage.height - top - height, left],
  };
}
