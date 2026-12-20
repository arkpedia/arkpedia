// Regenerate the checked-in browser fallbacks with the same artwork as the
// declared WebP icon. This is an offline maintenance command, outside CI/build.
// node scripts/build/build-browser-icons.mjs /path/to/arkpedia-image-assets
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { getSharp } from 'next/dist/server/image-optimizer/transform.js';

const revision = 'fb8ce98b867c148d4ffe6c301c9b03ba45e79d7b';
const sha256 = 'd0081971130533584e707285b684050aa6ede60167bfd67429e397e1e2df693a';
if (!process.argv[2]) throw new Error('Supply the path to the arkpedia-image-assets checkout.');
const webp = execFileSync('git', ['-C', process.argv[2], 'show', `${revision}:essential-icons/Arkpedia.webp`]);
if (createHash('sha256').update(webp).digest('hex') !== sha256) throw new Error('Arkpedia icon differs from the pinned manifest.');

const sharp = getSharp(1);
const png = size => sharp(webp).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
const touch = await png(180);
const sizes = [16, 32, 48];
const frames = await Promise.all(sizes.map(png));
// ICO consists of a six-byte header, one 16-byte entry per size and the PNG frames.
const directory = Buffer.alloc(6 + 16 * sizes.length);
directory.writeUInt16LE(1, 2); // icon
directory.writeUInt16LE(sizes.length, 4);
let offset = directory.length;
frames.forEach((frame, i) => {
  const entry = 6 + 16 * i;
  directory[entry] = directory[entry + 1] = sizes[i];
  directory.writeUInt16LE(1, entry + 4); // planes
  directory.writeUInt16LE(32, entry + 6); // RGBA
  directory.writeUInt32LE(frame.length, entry + 8);
  directory.writeUInt32LE(offset, entry + 12);
  offset += frame.length;
});
writeFileSync('public/favicon.ico', Buffer.concat([directory, ...frames]));
writeFileSync('public/apple-touch-icon.png', touch);
writeFileSync('public/apple-touch-icon-precomposed.png', touch);
