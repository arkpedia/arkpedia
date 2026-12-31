import { useEffect, useRef } from 'react';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';

// Deterministic positions keep a resize or a season change from scattering the sky.
function scatter(i: number) {
  const x = Math.sin(i * 9283.71) * 9274.37;
  return x - Math.floor(x);
}
const tones = ['#ffc47b', '#cefe8e', '#ff9882', '#8ddaff', '#a8ffed', '#ffbe6c', '#ffc2b2', '#70ffef'];

function weather(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, season: number) {
  const water = season === 3 || season === 7;
  const snow = season === 4;
  const hue = tones[season] ?? '#86ecef';
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  // Haze passes across the ridge. Its light catches the deck at a slower tempo.
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.translate(w * (.46 + .25 * Math.sin(t * .22 + i * 2)), h * (.68 - i * .38));
    ctx.scale(w * .44, h * (.33 + .14 * Math.cos(t * .34 + i)));
    const mist = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    mist.addColorStop(0, hue + '48');
    mist.addColorStop(1, hue + '00');
    ctx.fillStyle = mist;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  if (water || snow) {
    // Arctic light and reflections, inspired by the folded bands in the Terra map.
    for (let band = 0; band < 2; band++) {
      const curtain = ctx.createLinearGradient(0, 0, 0, h * .5);
      curtain.addColorStop(0, hue + '0a');
      curtain.addColorStop(.72, hue + '55');
      curtain.addColorStop(1, hue + '03');
      ctx.fillStyle = curtain;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let i = 0; i <= 76; i++) {
        const phase = i * .105 + t * .45 + band * 2;
        ctx.lineTo(i / 76 * w, h * (.27 + .11 * Math.sin(phase) + .076 * Math.sin(phase * 2.4 - t * .38)));
      }
      ctx.lineTo(w, 0);
      ctx.fill();
    }
  }
  ctx.fillStyle = hue;
  ctx.strokeStyle = hue;
  const falling = snow || season === 6;
  for (let i = 1; i < Math.min(115, 28 + w / 12); i++) {
    const z = scatter(i * 2);
    const age = (scatter(i + 11) + t * (.055 + z * .15)) % 1;
    const wind = Math.sin(age * 5 + i) * 7;
    const px = w * scatter(i + 99) + wind + (falling ? age * 32 : 0);
    const py = h * (falling ? age : 1 - age);
    ctx.globalAlpha = Math.sin(age * Math.PI) * (.44 + .55 * z);
    ctx.beginPath();
    if (season === 6) ctx.ellipse(px, py, 1 + z * 2.3, .7, t + i, 0, Math.PI * 2);
    else ctx.arc(px, py, .5 + z * (water || snow ? 1.65 : 1), 0, Math.PI * 2);
    if (water && z > .53) ctx.stroke();
    else ctx.fill();
  }
  ctx.restore();
}

/** One decorative layer per visible panorama. The picture, controls and scene
 * selection do not depend on the canvas or a running clock. */
export default function TerraWeather({ season }: { season: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frame = 0, previous = 0, visible = false, w = 0, h = 0;
    function draw(time: number) {
      frame = requestAnimationFrame(draw);
      if (time - previous < 1000 / 24 || !w || !h) return;
      previous = time;
      weather(ctx!, w, h, time / 1000, season);
    }
    const sync = () => {
      cancelAnimationFrame(frame);
      ctx.clearRect(0, 0, w, h);
      if (visible && !document.hidden) frame = requestAnimationFrame(draw);
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    const resize = new ResizeObserver(([entry]) => {
      w = entry.contentRect.width;
      h = entry.contentRect.height;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    });
    observer.observe(canvas);
    resize.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener('visibilitychange', sync);
      cancelAnimationFrame(frame);
      ctx.clearRect(0, 0, w, h);
    };
  }, [season, reduced]);
  return <canvas aria-hidden="true" ref={ref} className="terra-weather" />;
}
