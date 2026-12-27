import type { RuneEffect } from '@/lib/ccb/types';

export type RunEffect = RuneEffect;

export interface RunItem {
  id: string;
  name: string;
  description: string;
  icon?: string;
  aspdPerFiveIngots?: number;
  requiresFloor?: string;
  effects?: RunEffect[];
  dreadfulOrRemnant?: RunEffect[];
  remnant?: RunEffect[];
  /** Has a rule that cannot be represented on a fixed stat sheet. */
  partial?: boolean;
  minDifficulty?: number;
  maxDifficulty?: number;
  exclusive?: string;
}

export interface RunControl {
  id: string;
  name: string;
  description: string;
  options: RunItem[];
  multiple?: boolean;
}

export interface Ending {
  id: string;
  name: string;
  art?: string;
  steps: string[];
  /** Original checklist text, kept as storage keys when a release translates the steps. */
  stepKeys?: string[];
  /** Route instructions reference this season’s artifacts by ID. */
  stepItems?: { id: string; how: string; kind?: 'optional' | 'avoid' }[][];
  source: string;
}

export interface RunData {
  guide?: import('./guide').FieldGuide;
  season: number;
  artifacts: RunItem[];
  squads: RunItem[];
  mechanics: RunControl[];
  endings: Ending[];
}

export interface RunState {
  squad: string;
  ingots?: number;
  artifacts: string[];
  choices: Record<string, string[]>;
}
