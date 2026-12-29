const { existsSync, readdirSync } = require('node:fs');
const { resolve } = require('node:path');
function stagedImages(folder) {
  const directory = resolve(__dirname, 'public/endfield', folder);
  return existsSync(directory) ? readdirSync(directory).filter(file => file.endsWith('.webp')).join(',') : '';
}

/** @type {import('next').NextConfig} */
module.exports = {
  output: 'export',
  images: { unoptimized: true },
  devIndicators: false,
  env: {
    NEXT_PUBLIC_ENDFIELD_EDITION: '1',
    NEXT_PUBLIC_ENDFIELD_REFERENCE: existsSync(resolve(__dirname, '../data/endfield-reference.json')) ? '1' : '',
    NEXT_PUBLIC_ENDFIELD_GEAR: existsSync(resolve(__dirname, '../data/endfield-builds.json')) ? '1' : '',
    NEXT_PUBLIC_ENDFIELD_SKINS: existsSync(resolve(__dirname, '../data/endfield-patches.json')) && require('../data/endfield-patches.json').skins?.length ? '1' : '',
    NEXT_PUBLIC_ENDFIELD_ICONS: stagedImages('icon'),
  },
  // Share the app's UI and its hydrated build inputs, without exporting its routes.
  experimental: { externalDir: true },
};
