import type { BattleplanData, Contract, MapDetails, RuneEffect } from './types';

/** One indicator of a Holographic Combat Matrix stage (the game's recalRune). */
export interface MatrixIndicator {
  id: string;
  score: number;
  /** A base indicator: part of the stage's fixed conditions, worth no score. */
  essential: boolean;
  /** Indicators that share this are alternatives: at most one, and for base indicators exactly one. */
  exclusion: string | null;
  family: string;
  icon: string | null;
  /** The official English, where Global has run the batch. */
  description: string | null;
  originalDescription: string;
  effects: RuneEffect[];
}
export interface MatrixStage {
  id: string;
  level: string;
  code: string;
  name: string | null;
  originalName: string;
  origin: string | null;
  originalOrigin: string;
  originType: string | null;
  originalOriginType: string;
  description: string | null;
  originalDescription: string;
  series: string | null;
  originalSeries: string;
  logo: string;
  pic: string;
  medalScore: number;
  platedScore: number;
  indicators: MatrixIndicator[];
}
export interface MatrixBatch { id: string; number: number; startTs: number; pic: string; /** Global has run it: its texts are the official English. */ official: boolean; stages: MatrixStage[] }
export interface MatrixArchive { source: string; note: string; batches: MatrixBatch[] }
/** A batch as the catalogue ships it: each stage with its map and enemy records, once they are published. */
export type MatrixCatalogue = (Omit<MatrixBatch, 'stages'> & { stages: (MatrixStage & { details: MapDetails | null })[] })[];

/** The indicators in the rows the game draws: alone, or as a group of alternatives ("OR"). */
export interface IndicatorSlot { key: string; alternatives: MatrixIndicator[]; fixed: boolean }
export function indicatorSlots(stage: MatrixStage, essential: boolean): IndicatorSlot[] {
  const slots: IndicatorSlot[] = [];
  for (const row of stage.indicators.filter(item => item.essential === essential)) {
    const group = row.exclusion ? slots.find(slot => slot.key === `or:${row.exclusion}`) : undefined;
    if (group) group.alternatives.push(row);
    else slots.push({ key: row.exclusion ? `or:${row.exclusion}` : row.id, alternatives: [row], fixed: essential && !row.exclusion });
  }
  // The game lists the free indicators first, then the groups of alternatives.
  return [...slots.filter(slot => slot.alternatives.length === 1 || slot.fixed), ...slots.filter(slot => slot.alternatives.length > 1 && !slot.fixed)];
}

/** What a stage starts with: every fixed base indicator and the first of each base group. */
export function baseSelection(stage: MatrixStage): string[] {
  return indicatorSlots(stage, true).map(slot => slot.alternatives[0].id);
}

/** A base group always keeps exactly one indicator; an extra one toggles and replaces its alternative. */
export function toggleIndicator(stage: MatrixStage, selected: readonly string[], id: string): string[] {
  const row = stage.indicators.find(item => item.id === id);
  if (!row) return [...selected];
  const rivals = new Set(row.exclusion ? stage.indicators.filter(item => item.exclusion === row.exclusion && item.essential === row.essential).map(item => item.id) : []);
  if (row.essential) return rivals.size ? [...selected.filter(item => !rivals.has(item)), id] : [...selected];
  if (selected.includes(id)) return selected.filter(item => item !== id);
  return [...selected.filter(item => !rivals.has(item)), id];
}

export function matrixScore(stage: MatrixStage, selected: readonly string[]): number {
  return stage.indicators.filter(item => selected.includes(item.id)).reduce((sum, item) => sum + item.score, 0);
}
export function maximumMatrixScore(stage: MatrixStage): number {
  return indicatorSlots(stage, false).reduce((sum, slot) => sum + Math.max(...slot.alternatives.map(item => item.score)), 0);
}

/** The same shape the Contingency Contract helpers read, so effects are applied by the one set of rules. */
export function asContract(row: MatrixIndicator): Contract {
  return { id: row.id, runeId: row.id, name: '', description: row.description ?? row.originalDescription, score: row.score, icon: row.icon ?? undefined, group: row.family, exclusion: row.exclusion, effects: row.effects, x: 0, y: 0, adjacent: [] };
}

type Seasons = BattleplanData['seasons'];
/** The batches as the Battleplan workspace's seasons and maps, so its stage, enemy and operator panels serve both modes. */
export function matrixSeasons(batches: MatrixCatalogue): Seasons {
  return batches.map(batch => ({ id: batch.id, name: `Batch #${batch.number}`, number: batch.number, maps: batch.stages.map(stage => ({
    id: stage.id, stage: stage.id, name: stage.name ?? stage.originalName, originalName: stage.originalName, area: stage.origin ?? stage.originalOrigin, main: false, logo: stage.logo,
    details: stage.details,
    groups: [true, false].map(essential => ({ id: essential ? 'base' : 'extra', name: essential ? 'Base' : 'Extra', originalName: '', x: 0, y: 0, width: 0,
      contracts: stage.indicators.filter(row => row.essential === essential).map(asContract) })),
  })) }));
}
