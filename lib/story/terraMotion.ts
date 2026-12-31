// A moving silhouette needs a replacement tile with those triangles omitted.
export function requiresMapBacking(effects = '') {
  return /cloth|train|gear|rigid/.test(effects);
}

/** Fixed projection from image-assets/scripts/build_story_map_motion.cjs.
 * The crop and the origin of the geometry are both tile-relative. */
export function unpackMapMotion(bytes: ArrayBuffer, span: number) {
  const data = new DataView(bytes);
  const x = data.getInt16(4, true) / 512, y = data.getInt16(6, true) / 512;
  const left = data.getInt16(8, true), top = data.getInt16(10, true);
  const width = data.getInt16(12, true), height = data.getInt16(14, true);
  const end = 20 + data.getUint32(16, true);
  if (data.getUint32(0) !== 0x544d4131 || bytes.byteLength > 1024 * 1024 || end > bytes.byteLength ||
      width < 1 || height < 1 || width > span * 2 || height > span * 2 ||
      Math.abs(left) > span || Math.abs(top) > span || Math.abs(x) > span || Math.abs(y) > span) {
    throw new Error('Invalid Terra motion crop');
  }
  const projection = [
    2 * (span / 2 + x - left) / width - 1, 1 - 2 * (span / 2 + y - top) / height,
    2 / width, 2 / height,
  ];
  return { left, top, width, height, projection, mesh: bytes.slice(20, end),
    backing: end < bytes.byteLength ? bytes.slice(end) : undefined };
}
