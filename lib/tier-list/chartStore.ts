/**
 * Where the reader's chart is kept: one localStorage key for each edition's maker, apart from
 * their tier list, read and written only here (CLAUDE.md, "Arkpedia accounts": one store per
 * piece of reader data, so a later account upload has one source).
 */
import type { Edition } from '@/lib/edition/editions';
import { defaultKindsForGame, endfieldBoard, ENDFIELD_RARITIES } from './catalogue';
import { defaultChart, parseChart, type ChartState } from './chart';
import { createLocalStore, seedFrom, type LocalStore } from './localStore';

export const CHART_KEY = 'arkpedia:chart-maker:v1';
export const CHART_EVENT = 'arkpediaChartMakerChanged';

/** A new chart in an edition's maker. */
export const newChart = (edition: Edition): ChartState => edition === 'endfield'
  ? { ...defaultChart(), kinds: defaultKindsForGame('endfield'), rarities: [...ENDFIELD_RARITIES] } : defaultChart();

/** Each edition's saved chart; an Endfield one made in Arkpedia's maker opens the Endfield maker
 *  until it has its own (store.ts tierListStores). */
export const chartStores: Record<Edition, LocalStore<ChartState>> = {
  arknights: createLocalStore(CHART_KEY, CHART_EVENT, parseChart, newChart('arknights')),
  endfield: createLocalStore(`${CHART_KEY}:endfield`, `${CHART_EVENT}:endfield`, parseChart, newChart('endfield'),
    seedFrom(CHART_KEY, parseChart, chart => endfieldBoard(chart, [...chart.cells, ...chart.bingo?.cells ?? []].flatMap(cell => cell.items).concat(chart.points.map(point => point.id))))),
};
