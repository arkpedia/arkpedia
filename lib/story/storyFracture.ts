import { entrySeconds } from './storyKeyArt';
import type { StoryTimeline } from './storyPanelTimeline';

// A procedural substitute for TA-11's two glass impacts. Keep the 1280×720
// stage, the impact centre (+180,+27) and the two bursts at .22s and .8s.
// The same entry fraction always produces the same frame, including seeks.
const unit = (value:number) => Math.min(1, Math.max(0, value));

export const fractureTimeline:StoryTimeline = {
  art:'act49side_02', closed:false, looping:false, close() {},
  draw(ctx, entry, playback) {
    const seconds = entry * entrySeconds.act49side_02[0];
    if (ctx.canvas.width !== 1280) {
      ctx.canvas.width = 1280;
      ctx.canvas.height = 720;
    }
    ctx.save();
    ctx.fillStyle = 'black';
    ctx.fillRect(0,0,1280,720);
    ctx.translate(820,333);
    const haze = ctx.createRadialGradient(0,0,0,0,0,470);
    haze.addColorStop(0, 'rgba(217,222,230,.38)');
    haze.addColorStop(1, 'transparent');
    ctx.fillStyle = haze;
    ctx.globalAlpha = unit((seconds - .16) * 6);
    ctx.fillRect(-470,-470,940,940);
    ctx.fillStyle = ctx.strokeStyle = 'rgb(220,213,213)';
    let seed = 907;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 32; i++) {
      const age = seconds - (i % 2 ? .8 : .22);
      const spread = unit(age * 8);
      ctx.save();
      ctx.rotate((i + random() * .75) * Math.PI / 16);
      const length = spread * (240 + 660 * random());
      const width = 1 + random() ** 2 * 9;
      const bend = random() * 60 - 30;
      const brightness = spread * (.12 + .38 * random());
      ctx.globalAlpha = brightness;
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.lineTo(length * .23, bend);
      ctx.lineTo(length,0);
      ctx.lineTo(length * .25, bend + width);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Hairline branches start on a crack, splitting into shorter facets.
      for (let j = 0; j < 12; j++) {
        const along = random() ** 2;
        const x = length * along;
        const y = bend * Math.min(along / .23, (1 - along) / .77);
        const size = spread * (12 + random() * 68);
        const offset = size * (random() - .5);
        ctx.globalAlpha = brightness * random();
        ctx.beginPath();
        ctx.moveTo(x,y);
        ctx.lineTo(x + size * .36,y + offset);
        ctx.lineTo(x + size,y + offset * 1.5);
        ctx.stroke();
        ctx.lineTo(x + size * .38,y + offset + random() * 5);
        ctx.fill();
      }
      // Fine splinters catch the light twice and settle as the dust clears.
      for (let j = 0; j < 24; j++) {
        const x = spread * random() ** 2 * 360;
        const y = (random() - .5) * 110;
        const size = 1 + random() ** 4 * 13;
        ctx.globalAlpha = brightness * random() * (1 - .6 * unit(age));
        ctx.fillRect(x,y,size,size * .42);
      }
      ctx.restore();
    }
    ctx.restore();
    return { seconds, live:playback ?? seconds };
  },
};
