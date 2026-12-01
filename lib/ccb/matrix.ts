import type { Contract, RuneEffect } from './types';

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
  description: string;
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
  description: string;
  series: string | null;
  originalSeries: string;
  logo: string;
  pic: string;
  medalScore: number;
  platedScore: number;
  indicators: MatrixIndicator[];
}
export interface MatrixBatch { id: string; number: number; startTs: number; pic: string; stages: MatrixStage[] }
export interface MatrixArchive { source: string; note: string; batches: MatrixBatch[] }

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

/** The same shape the Contingency Contract helpers read, so effects are summarised by the one set of rules. */
export function asContract(row: MatrixIndicator): Contract {
  return { id: row.id, runeId: row.id, name: '', description: row.description, score: row.score, icon: row.icon ?? undefined, group: row.family, exclusion: row.exclusion, effects: row.effects, x: 0, y: 0, adjacent: [] };
}
