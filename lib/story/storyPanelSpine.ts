import { loadAssetImage } from '@/lib/assets/assetRetry';
import { chibiAtlas } from '@/lib/operators/chibiAtlas';
import { premultipliedTexture } from '@/lib/spine/premultipliedTexture';
import type { spine as SpineRuntime } from '@/lib/vendor/spine-3.8/spine-webgl';

export type StorySpine = {
  json:{skeleton:{spine:string; x:number; y:number; width:number; height:number}};
  atlas:string; tex:number; animation:string; loop:boolean; scale:number; timeScale:number;
};

// Each readback can copy the entire backing store, even for a small
// viewport. Share one surface between story layers, independent of the
// grow-only chibi canvas, so it can shrink when motion quality changes.
function makeSurface(spine:typeof SpineRuntime) {
  const canvas = document.createElement('canvas');
  const context = new spine.webgl.ManagedWebGLRenderingContext(canvas, {
    alpha:true, premultipliedAlpha:true, antialias:true, preserveDrawingBuffer:true,
  });
  const renderer = new spine.webgl.SceneRenderer(canvas,context,true);
  return { canvas,context,renderer,users:0,tier:0 };
}
let shared:ReturnType<typeof makeSurface>|undefined;

/** A single local atlas page. Neither the atlas nor the skeleton may
 * request additional files. */
export async function createStorySpine(info:StorySpine, file:File) {
  const box = info.json.skeleton;
  const scale = info.scale;
  if (box.spine !== '3.8.99' || !(scale > 0) || !Number.isFinite(info.timeScale) ||
    ![box.x,box.y,box.width,box.height].every(Number.isFinite) || !(box.width > 0 && box.height > 0) ||
    Math.max(box.width, box.height)*scale > 2048 || typeof info.atlas !== 'string' || info.atlas.length > 100_000)
    throw new Error('Unsupported local skeleton');
  const { spine } = await import('@/lib/vendor/spine-3.8/spine-webgl');
  let image:HTMLImageElement;
  const url = URL.createObjectURL(file);
  try {
    image = await loadAssetImage(url);
  } finally { URL.revokeObjectURL(url); }
  const surface = shared ??= makeSurface(spine);
  surface.users++;
  const { context, renderer, canvas:buffer } = surface;
  const release = () => {
    if (--surface.users) return;
    renderer.dispose();
    context.gl.getExtension('WEBGL_lose_context')?.loseContext();
    shared = undefined;
  };
  let cleanup = release;
  try {
    const gl = context.gl;
    const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (gl.isContextLost() || !limit || Math.max(image.naturalWidth,image.naturalHeight) > limit)
      throw new Error('Unavailable local atlas');
    const texture = premultipliedTexture(spine, context, image);
    cleanup = () => { texture.dispose(); release(); };
    const atlas = chibiAtlas(spine, info.atlas, () => texture);
    if (atlas.pages.length !== 1) throw new Error('Invalid local atlas');
    const parser = new spine.SkeletonJson(new spine.AtlasAttachmentLoader(atlas));
    parser.scale = scale;
    const data = parser.readSkeletonData(info.json);
    const pose = new spine.Skeleton(data);
    const clip = data.findAnimation(info.animation);
    if (!clip) throw new Error('Missing local animation');
    const canvas = document.createElement('canvas');
    const layer = canvas.getContext('2d');
    if (!layer) throw new Error('Local drawing buffer unavailable');
    const width = Math.ceil(box.width*scale) + 128, height = Math.ceil(box.height*scale) + 128;
    const x = (box.x + box.width/2)*scale, y = (box.y + box.height/2)*scale;
    return {
      draw(ctx:CanvasRenderingContext2D, seconds:number, compact = false) {
        if (gl.isContextLost()) throw new Error('Local graphics unavailable');
        pose.setToSetupPose();
        clip.apply(pose, 0, seconds*info.timeScale, info.loop, [], 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
        pose.updateWorldTransform();
        const tier = compact ? ctx.canvas.width/1280 : 1;
        const w = Math.ceil(width*tier), h = Math.ceil(height*tier);
        if (surface.tier !== tier || buffer.width < w || buffer.height < h) {
          buffer.width = surface.tier === tier ? Math.max(w,buffer.width) : w;
          buffer.height = surface.tier === tier ? Math.max(h,buffer.height) : h;
          surface.tier = tier;
        }
        if (gl.drawingBufferWidth < w || gl.drawingBufferHeight < h)
          throw new Error('Local drawing buffer unavailable');
        gl.viewport(0,0,w,h);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0,0,w,h);
        gl.clearColor(0,0,0,0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        renderer.camera.position.x = x;
        renderer.camera.position.y = y;
        renderer.camera.viewportWidth = width;
        renderer.camera.viewportHeight = height;
        renderer.camera.update();
        renderer.begin();
        renderer.drawSkeleton(pose,true);
        renderer.end();
        gl.disable(gl.SCISSOR_TEST);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        layer.clearRect(0,0,w,h);
        layer.drawImage(buffer,0,buffer.height-h,w,h,0,0,w,h);
        ctx.save();
        ctx.scale(1,-1);
        ctx.drawImage(canvas, x-width/2, -y-height/2,width,height);
        ctx.restore();
      },
      close:cleanup,
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}
