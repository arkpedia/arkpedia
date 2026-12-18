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
  steps: string[];
  source: string;
}

export interface RunData {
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
