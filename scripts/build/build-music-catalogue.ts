import fs from 'node:fs';
import path from 'node:path';
import { EVENT_ALBUM_FILE } from '../../lib/events/eventAlbums';
import { buildEventAlbums } from '../../lib/events/buildEventAlbums';
import { getAllAlbums, getAllPlayerSongs } from '../../lib/music/albumsData';
import { projectMusicCatalogue } from '../../lib/music/musicCatalogue';
import { withReviewedPageRecordings } from '../../lib/music/pageRecordingsServer';

// The music player's queue, from the same albums.json the release's music pages are built
// from. scripts/content/export.mjs publishes it in the release; prebuild and predev write
// the deployment's own fail-safe copy (lib/music/musicCatalogue.ts). Every song the player can
// play: the ones on YouTube, then the ones only Monster Siren has, played from Monster Siren.
const output = projectMusicCatalogue(getAllPlayerSongs());
if (!output.songs.length) throw new Error('No playable songs in data/albums.json; refusing to write an empty music catalogue');
output.songs = withReviewedPageRecordings(output.songs);

const destination = path.join(process.cwd(), 'public/music-catalogue.json');
fs.writeFileSync(destination, `${JSON.stringify(output)}\n`);
console.log(`Wrote ${output.songs.length} music catalogue songs to ${destination}`);

const albumIndex = buildEventAlbums(getAllAlbums());
const albumPath = path.join(process.cwd(), 'public', EVENT_ALBUM_FILE);
fs.mkdirSync(path.dirname(albumPath), { recursive: true });
fs.writeFileSync(albumPath, JSON.stringify(albumIndex));
