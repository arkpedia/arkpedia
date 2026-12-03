import { spine } from '../vendor/spine-3.8/spine-webgl';

export type GameUiSpineSource = {
  node: number;
  atlasFile: string;
  atlasPage: string;
  skeletonFile: string;
  animation: string;
  skin: string;
  start: number;
  scale: number;
  timeScale: number;
  loop: boolean;
};

export function createGameUiSpine(
  gl: WebGL2RenderingContext,
  source: GameUiSpineSource,
  texture: { width: number; height: number },
  atlasText: string,
  skeletonText: string,
) {
  const page = new spine.FakeTexture(new Image(texture.width, texture.height));
  const atlas = new spine.TextureAtlas(atlasText, (name) => {
    if (name !== source.atlasPage) throw new Error('Unsupported event Spine atlas page');
    return page;
  });
  if (atlas.pages.length !== 1) throw new Error('Unsupported event Spine atlas');
  const parser = new spine.SkeletonJson(new spine.AtlasAttachmentLoader(atlas));
  parser.scale = source.scale;
  const data = parser.readSkeletonData(skeletonText);
  if (data.version !== '3.8.99' || data.slots.some(slot => slot.blendMode !== spine.BlendMode.Normal)) {
    throw new Error('Unsupported event Spine skeleton');
  }
  const skeleton = new spine.Skeleton(data);
  if (source.skin) skeleton.setSkinByName(source.skin);
  const animation = data.findAnimation(source.animation);
  if (!animation) throw new Error('Event Spine animation unavailable');
  const renderer = new spine.webgl.SkeletonRenderer(new spine.webgl.ManagedWebGLRenderingContext(gl), false);
  renderer.premultipliedAlpha = true;

  return (time: number, tint: number[], opacity: number) => {
    if (time < source.start) return [];
    skeleton.setToSetupPose();
    animation.apply(skeleton, 0, (time - source.start) * source.timeScale, source.loop, [],
      1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    const vertices: number[] = [];
    // The vendored renderer only calls these two batcher methods. Use its
    // native clipping and attachment order, then upload through GameUiPlayer.
    const batch: Pick<spine.webgl.PolygonBatcher, 'setBlendMode' | 'draw'> = {
      setBlendMode(src, dst) {
        if (src !== gl.ONE || dst !== gl.ONE_MINUS_SRC_ALPHA) throw new Error('Unsupported event Spine blend');
      },
      draw(_texture, floats, indices) {
        if (!indices.length) return;
        const first = indices[0] * 8;
        const alpha = floats[first + 5];
        // Unity's MeshGenerator writes premultiplied Color32 vertex colors.
        const alphaByte = Math.trunc(alpha * 255);
        const color = [2, 3, 4].map(channel =>
          (alpha ? Math.trunc(floats[first + channel] / alpha * alphaByte) : 0) * tint[channel - 2] / 255);
        const a = alphaByte * tint[3] * opacity / 255;
        for (const index of indices) {
          const offset = index * 8;
          // The event texture upload flips Y and uses GLSL's bottom origin.
          vertices.push(floats[offset], floats[offset + 1], 0, 1, ...color, a,
            floats[offset + 6], 1 - floats[offset + 7]);
        }
      },
    };
    renderer.draw(batch as spine.webgl.PolygonBatcher, skeleton);
    return vertices;
  };
}
