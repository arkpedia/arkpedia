// Build-time only: the Endfield albums the home page's Music panel and the search show
// (lib/pageData.ts), and whose covers stage-assets.mjs bundles. Their songs play in the one Sound
// Archive on www since 2026-12-15; this site publishes no music catalogue of its own.
import albums from '@/data/endfield-albums.json';
import { catalogueAlbums } from '@/lib/music/albumsData';

export const endfieldAlbums = catalogueAlbums([], albums);
