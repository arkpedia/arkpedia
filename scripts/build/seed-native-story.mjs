/** Older data releases predate the fallback reader. Supply its empty, bundled snapshot once. */
import fs from 'node:fs';
import { pullStorySupplement } from '../content/pull-story-supplement.mjs';
const file = 'data/story-native.json';
if (!fs.existsSync(file)) fs.writeFileSync(file, '{"chapters":{}}\n');
// Also covers --if-missing starts and imports refreshed since hydration.
await pullStorySupplement();
