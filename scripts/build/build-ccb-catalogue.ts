import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildBattleplanCatalogues } from '../../lib/ccb/server';

const { ccb, matrix } = buildBattleplanCatalogues({ warnMissing: true });
const output = path.join(process.cwd(), 'public/_ccb');
fs.mkdirSync(output, { recursive: true });

for (const name of fs.readdirSync(output)) {
  if (/^(?:catalogue|matrix)(?:-[a-f0-9]{16})?\.json$/.test(name)) fs.rmSync(path.join(output, name));
}

function writeCatalogue(prefix: 'catalogue' | 'matrix', data: unknown): string {
  const bytes = JSON.stringify(data);
  const revision = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  const file = `${prefix}-${revision}.json`;
  fs.writeFileSync(path.join(output, file), bytes);
  return `/_ccb/${file}`;
}

const catalogueUrl = writeCatalogue('catalogue', ccb);
const matrixCatalogueUrl = writeCatalogue('matrix', matrix);
fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify({ catalogueUrl, matrixCatalogueUrl }));
console.log(`Built CCB catalogue: ${ccb.seasons.length} seasons, ${matrix.matrix.length} matrix batches, ${ccb.operators.length} operators`);
