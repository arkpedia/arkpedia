import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { archive, conditionalRoutesFit, mapDetails } from '../../lib/ccb/server';
import { getAllOperators } from '../../lib/operators/operators';
import { getOperatorIconPath } from '../../lib/operators/operatorIcon';
import type { BattleplanData } from '../../lib/ccb/types';
import type { MatrixArchive } from '../../lib/ccb/matrix';

const matrix = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'config/ccb-matrix.json'), 'utf8')) as MatrixArchive;
const catalogue: BattleplanData = {
  seasons: [...archive.seasons].reverse().map(season => ({ ...season, maps: season.maps.map(map => {
    const details = mapDetails(map.stage);
    // A season archived before its stage records are published still lists its contracts.
    if (!details) console.warn(`CCB: no stage record for ${map.stage} yet (map ${map.id})`);
    return { ...map, details };
  }) })),
  operators: getAllOperators().map(row => row.name).sort((a, b) => a.localeCompare(b)),
  operatorIcons: Object.fromEntries(getAllOperators().map(row => [row.name, getOperatorIconPath(row)])),
  source: archive.source,
  // The stage view opened from the Stage card reads this table (StageDetailPanel's 'stage-tile-legend').
  // Batches in their own order, #1 first: it leads the row and is the one the page opens on. A stage's map and enemies come once its record is published.
  matrix: [...matrix.batches].sort((a, b) => a.number - b.number).map(batch => ({ ...batch, stages: batch.stages.map(stage => ({ ...stage, details: mapDetails(stage.id) })) })),
  hiddenSpawnsPlaced: [...archive.seasons.flatMap(season => season.maps.map(map => map.stage)), ...matrix.batches.flatMap(batch => batch.stages.map(stage => stage.id))].every(conditionalRoutesFit),
  stageTileLegend: JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/stage-tile-legend.json'), 'utf8')),
};
const output = path.join(process.cwd(), 'public/_ccb');
fs.mkdirSync(output, { recursive: true });
const bytes = JSON.stringify(catalogue);
const revision = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
// Local rebuilds reuse the directory; each deployment ships one immutable catalogue.
for (const name of fs.readdirSync(output)) {
  if (/^catalogue(?:-[a-f0-9]{16})?\.json$/.test(name)) fs.rmSync(path.join(output, name));
}
const file = `catalogue-${revision}.json`;
fs.writeFileSync(path.join(output, file), bytes);
fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify({ catalogueUrl: `/_ccb/${file}` }));
console.log(`Built CCB catalogue: ${catalogue.seasons.length} seasons, ${catalogue.operators.length} operators`);
