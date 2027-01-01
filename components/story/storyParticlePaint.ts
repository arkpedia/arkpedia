import { appearance, particleStreams, sampleParticles, trajectory, variation,
  type Emission, type ParticleProfile } from '@/lib/story/storyParticles';

const tau = Math.PI * 2;
const limit = (x:number, low:number, high:number) => Math.min(high, Math.max(low,x));

// Simple marks for accent particles. Keep these out of the transcript.
function accent(ctx:CanvasRenderingContext2D, name:string, size:number) {
  const mark:Record<string,string> = {
    emoji_question:'?', emoji_matter:'!', emoji_kira:'✦', emoji_proud:'✧', emoji_musicalnote:'♪',
    emoji_shy:'///', emoji_dizzy:'@', emoji_blackline:'|||',
  };
  if (name.startsWith('emoji_sweat')) {
    ctx.beginPath();
    ctx.arc(0,size/5,size/5,0,Math.PI);
    ctx.lineTo(0,-size/2);
    ctx.fill();
    return;
  }
  ctx.font = 'bold ' + size + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(0,0,0,.62)';
  ctx.lineWidth = size / 12;
  ctx.strokeText(mark[name],0,0);
  ctx.fillText(mark[name],0,0);
}

/** Reuse the authored coordinate frame and project each trajectory onto
 * the reader's layer. Glyphs approximate the footprint of textured quads.
 * The outer effect owns placement, roll, depth, fade and mirrored axes. */
export function particlePainter(ctx:CanvasRenderingContext2D, entries:Emission[], type:string, name:string, hit:boolean) {
  const canvas = ctx.canvas;
  const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
  const mobile = window.innerWidth <= 720;
  const scale = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt((hit ? 240000 : 870000) / (w*h)));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const width = canvas.width, height = canvas.height;
  const unit = hit ? width / (type === 'accent' ? 230 : type === 'slash' ? 1160 : type === 'lattice' ? 1280 : 780)
    : Math.sqrt(width * height / (1280 * 720));
  const sx = hit ? unit : width / 1280, sy = hit ? unit : height / 720;
  const streams = particleStreams(entries, hit ? (mobile ? 48 : 88) : (mobile ? 100 : 180));
  const incident = type === 'burst' || type === 'slash' || type === 'speed';
  const leaves = type === 'petals' || name === 'leavesfalling';
  const points = type === 'snow' || type === 'dust' || type === 'frost';
  const flares = type === 'embers' || type === 'light' || type === 'stage';
  const sound = name.startsWith('sound_wave') || name === 'roar';
  const colors = new Map<string,CanvasGradient>();
  const halo = (color:string, radius:number) => {
    let fill = colors.get(color);
    if (!fill) {
      fill = ctx.createRadialGradient(0,0,0,0,0,1);
      fill.addColorStop(0,color);
      fill.addColorStop(1,'transparent');
      if (colors.size >= 96) colors.clear();
      colors.set(color,fill);
    }
    ctx.fillStyle = fill;
    ctx.scale(radius,radius);
    ctx.fillRect(-1,-1,2,2);
  };
  const draw = (seed:number, progress:number, age:number, f?:ParticleProfile) => {
    if (!f) return;
    const { size, rotation, alpha, red, green, blue } = appearance(f, seed, progress, age);
    if (size <= 0 && !f.trail || !alpha) return;
    const { x, y, direction } = trajectory(f, seed, age);
    const left = width/2 + x*sx, top = height/2 - y*sy;
    const r = limit(size * unit / 2, .55, Math.max(width,height) * .8);
    if (left < -r || left > width+r || top < -r || top > height+r) return;
    const color = 'rgb(' + red + ' ' + green + ' ' + blue + ')';
    const intensity = Math.min(alpha, .88);
    ctx.setTransform(1,0,0,1,left,top);
    ctx.globalCompositeOperation = f.additive && size < 100 ? 'lighter' : 'source-over';
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.globalAlpha = intensity;
    if (f.trail) {
      const start = trajectory(f, seed, Math.max(0,age-(f.trail[1] || .25)));
      ctx.globalAlpha *= .36;
      ctx.lineWidth = limit(f.trail[0] * unit,.65,2.4);
      ctx.beginPath();
      ctx.moveTo((start.x-x)*sx,(y-start.y)*sy);
      ctx.lineTo(0,0);
      ctx.stroke();
    } else if (type === 'rain' && (f.stretch || f.speed)) {
      const length = limit(Math.abs(f.stretch || 2) * r*2, 4, height*.14);
      ctx.rotate(-direction);
      ctx.globalAlpha = Math.min(.5,Math.sqrt(intensity) * .63);
      ctx.fillRect(-length/2,0,length,limit(r*.7,.75,2.4));
    } else if (type === 'birds') {
      ctx.rotate(-rotation);
      const wing = -r*(.2+.4*Math.sin(age*10 + seed));
      ctx.beginPath();
      ctx.moveTo(-r,wing);
      ctx.quadraticCurveTo(-r*.3,-r*.25,0,r*.18);
      ctx.quadraticCurveTo(r*.3,-r*.25,r,wing);
      ctx.lineWidth = Math.max(1,r*.14);
      ctx.stroke();
    } else if (type === 'accent') {
      ctx.rotate(-rotation);
      accent(ctx,name,2*r);
    } else if (leaves || points) {
      ctx.rotate(-rotation);
      const blowing = name === 'blizzard' || name === 'avalanche';
      const radius = limit(r * (leaves ? .51 : blowing ? .4 : .25),blowing ? 1.15 : .65,leaves ? 16 : 5);
      if (blowing) ctx.globalAlpha = Math.min(.67,Math.sqrt(intensity));
      ctx.beginPath();
      ctx.ellipse(0,0,radius,leaves || blowing ? radius*.46 : radius*.9,0,0,tau);
      ctx.fill();
    } else if (type === 'signal' || type === 'lattice') {
      ctx.globalAlpha *= type === 'signal' ? .18 : .58;
      if (type === 'lattice') ctx.rotate(-rotation);
      ctx.fillRect(-r,0,2*r,limit(r*.025,1,6));
    } else if (sound || type === 'ripple' && size > 100) {
      ctx.lineWidth = limit(r*.016,.7,2.4);
      ctx.globalAlpha *= .56;
      ctx.beginPath();
      ctx.arc(0,0,r,0,tau);
      ctx.stroke();
    } else if (incident && (f.speed || f.stretch || type === 'slash') && size < 350) {
      ctx.rotate(f.speed ? -direction : -rotation);
      const length = limit(r*Math.abs(f.stretch || 1.5), 2, width*.16);
      ctx.fillRect(-length,0,length,limit(r*.14,.8,2.3));
    } else if (type === 'water' || type === 'ripple' || type === 'rain') {
      ctx.globalAlpha *= .55;
      ctx.beginPath();
      ctx.ellipse(0,0,limit(r*.48,.6,14),limit(r*.24,.7,4),-rotation,0,tau);
      ctx.stroke();
    } else {
      // Limit field brightness and avoid repeated full-frame flashes,
      // especially from static billboard layers with very high rates.
      ctx.globalAlpha *= type === 'smoke' ? .25 : size > 300 ? .09 : flares ? .4 : .32;
      if (type === 'smoke') {
        ctx.rotate(-rotation);
        ctx.scale(1,.75 + .25 * variation(seed,10));
      }
      halo(color, r);
    }
  };
  return (time:number) => {
    ctx.resetTransform();
    ctx.clearRect(0,0,width,height);
    sampleParticles(streams, time, draw);
    ctx.resetTransform();
    ctx.globalAlpha = 1;
  };
}
