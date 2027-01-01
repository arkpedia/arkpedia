// Only data from the property tables. No native programs or stencil operations.
export type Texture = {tex:number;scale:number[];offset:number[];wrap?:number[]};
export type StoryMaterial = {
  name?:string; shader?:string; blend?:number[]; floats?:Record<string,number>; colors?:Record<string,number[]>;
  textures?:Record<string,Texture>;
};
type Channels = Record<string,number>;
const unit = (value:number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

export function drawOverlay(ctx:CanvasRenderingContext2D, material:StoryMaterial,
  channels:Channels, width:number, height:number, fill:string) {
  const prop = (n:number, key:string) => unit(channels['_floatProperty' + n + '.floatValue'] ?? material.floats?.[key] ?? 0);
  if (material.name === 'frame') {
    const outerW = width*unit(material.floats?._OutWidth ?? 1);
    const outerH = height*unit(material.floats?._OutHeight ?? 1);
    const w = Math.min(outerW,width * prop(1, '_InWidth')), h = Math.min(outerH,height * prop(2, '_InHeight'));
    const radius = prop(3, '_Radius') * Math.min(w,h) / 2;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.rect((width-outerW)/2, (height-outerH)/2, outerW, outerH);
    ctx.roundRect((width-w)/2, (height-h)/2, w, h, radius);
    ctx.shadowColor = fill;
    ctx.shadowBlur = prop(4, '_OutSmooth') * 24;
    ctx.fill('evenodd');
    // Soften the inside independently, retaining the fully opaque rim.
    ctx.shadowBlur = unit(material.floats?._InSmooth ?? 0)*Math.min(w,h)*.15;
    ctx.fill('evenodd');
  } else if (material.name === 'glow') {
    const [r,g,b,a] = material.colors?._TintColor ?? [1,1,1,0];
    const rgb = [r,g,b].map(n => Math.round(unit(n)*255)).join(',');
    ctx.scale(width, height);
    const gradient = ctx.createRadialGradient(.5,.5,0,.5,.5,.5);
    gradient.addColorStop(0, 'rgba(' + rgb + ',' + unit(a) + ')');
    gradient.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,1,1);
  }
}

export function drawLens(ctx:CanvasRenderingContext2D, image:ImageBitmap,
  channels:Channels, width:number, height:number, offsetEnabled:boolean) {
  const amount = unit(channels['_floatProperty3.floatValue'] ?? 0);
  const inward = unit(channels['_floatProperty1.floatValue'] ?? 0);
  // Sample the animated offset only if its native property is enabled.
  const yOffset = offsetEnabled ? (channels['_vector4Property1.value.y'] ?? 0) : 0;
  const rows = amount ? 80 : 1;
  for (let i=0; i<rows; i++) {
    const y = (i+.5)/rows;
    const spread = 1 + (1-inward*2) * amount * (2*y-1)**2 * .35;
    const h = image.height/rows;
    ctx.drawImage(image, 0, h*i - yOffset*image.height, image.width, h, width*(1-spread)/2,
      height*i/rows, width*spread, height/rows + .25);
  }
}

type Mask = { texture:Texture; invert?:boolean; threshold?:number; softness?:number; distort?:boolean;
  channel?:1|2; influence?:number; dx?:number; dy?:number; angle?:number };

/** Match fields to the active property table. Saved properties can also
 * contain unrelated parameters left over from a previous material. */
export function storyMaterialPlan(material:StoryMaterial) {
  const { floats:f = {}, colors = {}, textures = {} } = material;
  const masks:Mask[] = [];
  const common = f._Dissolve != null || f._Mask != null || !!textures._Dissolve1_Tex;
  const control = common ? f._RgbCtrl === 1 : f._RgbCtrl === 0;
  if (common) {
    const speed = colors._Dissolve_Speed ?? [];
    if (f._Dissolve !== 0) for (const n of [1,2] as const) {
      const key = '_Dissolve' + n + '_';
      const texture = textures[key + 'Tex'];
      // An RGB-controlled wipe spans the material's threshold to fully
      // hidden (1). Adding a unit to a negative threshold leaks the layer.
      const threshold = f[key + 'Threshold'] ?? 0;
      if (texture) masks.push({ texture, invert:!!f[key + 'Invert'], threshold,
        distort:!!f[key + 'Distortion'],
        softness:f[key + 'Smoothness'] ?? 1, channel:control ? n : undefined, influence:1 - threshold,
        dx:speed[2*n-2], dy:speed[2*n-1] });
    }
    if (f._Mask !== 0 && textures._Mask_Tex) masks.push({ texture:textures._Mask_Tex, invert:!!f._Mask_Invert });
  } else if (textures._WeightTex && f._Amount != null) {
    masks.push({ texture:textures._WeightTex });
    if (textures._DissolveTex) masks.push({ texture:textures._DissolveTex, threshold:f._Amount, distort:!!f._DisturbInfluenceDissolveUV,
      softness:f._BorderWidth, dx:f._DissolveUSpeed, dy:f._DissolveVSpeed });
  } else {
    if (textures._DissolveTex && f._DissolveIntensity) {
      masks.push({ texture:textures._DissolveTex, threshold:control ? 0 : f._DissolveIntensity,
        channel:control ? 1 : undefined, influence:f._DissolveIntensity, softness:f._DissolveSoftness,
        dx:f._DissolveSpeedU, dy:f._DissolveSpeedV });
    }
    if (textures._DissolveMask) masks.push({ texture:textures._DissolveMask, angle:f._DissolveMaskRotate });
  }
  const color = colors._MainColor ?? colors._TintColor ?? colors._Color ?? [1,1,1,1];
  const custom = f._IntensityU != null || f._IntensityV != null;
  const noise = common ? (f._Distortion ? textures._Distortion_Tex : undefined) : textures._DisturbTex;
  const lens = material.name === 'fisheyes' || material.name === 'fisheyes_red';
  const speedU = (common ? f._BaseTex_SpeedU : f._MainUSpeed) ?? 0;
  const speedV = (common ? f._BaseTex_SpeedV : f._MainVSpeed) ?? 0;
  const distortion = noise && {
    noise, weight:textures._DisturbMask,
    u:(common ? f._Distortion_IntensityU : custom ? f._IntensityU : f._DisturbModeCtrl && f._DirectionCtrl ? 0 : f._DisturbIntensity) ?? 0,
    v:(common ? f._Distortion_IntensityV : custom ? f._IntensityV : f._DisturbModeCtrl && !f._DirectionCtrl ? 0 : f._DisturbIntensity) ?? 0,
    dx:(common ? f._Distortion_SpeedU : f._DisturbUSpeed) ?? 0,
    dy:(common ? f._Distortion_SpeedV : f._DisturbVSpeed) ?? 0,
    double:common ? !!f._Distortion_Dir : true,
    redControl:control && !custom,
  };
  const moving = !!(speedU || speedV || distortion?.dx || distortion?.dy || masks.some(mask => mask.dx || mask.dy));
  return { masks, control, color, intensity:(f._Intensity ?? f._MainIntensity ?? 1) * (colors._TintColor ? 2 : 1),
    base:textures._BaseTex ?? textures._ParticleTex ?? textures._MainTex, moving,
    distortion, lens, speedU, speedV, sampler:!!(lens || distortion || speedU || speedV || f._BaseTex_Channel) };
}

// Approximate the authored wipe with a smooth threshold. Green and blue
// are controls on UI-Fx-Common, so a fading green channel is not a red tint.
export function maskOpacity(value:number, threshold:number, softness:number) {
  if (!softness) return value > threshold ? 1 : 0;
  const t = unit((value-threshold)/softness);
  return t*t*(3-2*t);
}

/** Read the source image once, not the scene framebuffer. White alpha
 * masks and opaque grayscale maps both encode coverage in premultiplied R.
 * Bake clamp offsets here. Repeating maps pan via the Canvas pattern. */
export function prepareStoryMask(mask:Mask, image:ImageBitmap, budget:{pixels:number}) {
  const { texture, angle = 0, dx = 0, dy = 0 } = mask;
  const w = Math.min(1024, image.width), h = Math.min(720, image.height);
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently:true });
  if (!ctx || w*h > budget.pixels) return;
  budget.pixels -= w*h;
  ctx.canvas.width = w;
  ctx.canvas.height = h;
  ctx.drawImage(image, 0, 0, w, h);
  const pixels = ctx.getImageData(0,0,w,h);
  const raw = new Uint8Array(w*h), lut = new Uint8Array(256);
  const [u,v] = texture.offset, [sx,sy] = texture.scale;
  const clamp = texture.wrap?.[0] === 1 && texture.wrap?.[1] === 1 && !dx && !dy && !angle;
  const top = 1-v-sy;
  for (let y=0; y<h; y++) {
    const row = clamp ? Math.min(h-1, Math.max(0, Math.floor(top*h + (y+.5)*sy))) : y;
    for (let x=0; x<w; x++) {
      const col = clamp ? Math.min(w-1, Math.max(0, Math.floor(u*w + (x+.5)*sx))) : x;
      const i = (row*w + col)*4;
      raw[y*w+x] = Math.round(pixels.data[i]*pixels.data[i+3]/255);
    }
  }
  let last = NaN;
  return (target:CanvasRenderingContext2D, width:number, height:number, rgb:number[], seconds:number) => {
    const control = mask.channel ? rgb[mask.channel]*(mask.influence ?? 1) : 0;
    const level = Math.round(((mask.threshold ?? 0) + control)*255);
    if (level !== last) {
      last = level;
      for (let i=0; i<256; i++) {
        const sample = (mask.invert ? 255-i : i)/255;
        const opacity = mask.threshold == null ? sample : maskOpacity(sample, level/255, mask.softness ?? 1);
        lut[i] = Math.round(opacity*255);
      }
      for (let i=0; i<raw.length; i++) pixels.data[i*4+3] = lut[raw[i]];
      ctx.putImageData(pixels, 0, 0);
    }
    target.globalCompositeOperation = 'destination-in';
    if (clamp || !sx || !sy) {
      target.drawImage(ctx.canvas, 0, 0, width, height);
      return;
    }
    const pattern = target.createPattern(ctx.canvas, 'repeat');
    if (!pattern) return;
    const uv = new DOMMatrix().translateSelf(width/2,height/2).rotateSelf(-angle)
      .translateSelf(-width/2,-height/2).scaleSelf(width/sx,height/sy)
      .translateSelf(-(u+dx*seconds)%1, -(top-dy*seconds)%1).scaleSelf(1/w,1/h);
    pattern.setTransform(uv);
    target.fillStyle = pattern;
    target.fillRect(0, 0, width, height);
  };
}
