/** What the Trends chart needs from either view: operators and enemies both become these. */
export interface PlotAxis {
  label: string;
  /** A date axis spaces its labels along a timeline; a step axis only has whole values. */
  kind?: 'date' | 'step';
  format: (value: number, tick?: boolean) => string;
}

export interface PlotPoint {
  /** Unique in the plot. Enemy names repeat, so enemies use their handbook slug. */
  id: string;
  name: string;
  icon?: string | null;
  /** A CSS color for the dot and the portrait underline. */
  color: string;
  x: number;
  y: number;
}

export interface PlotNoun { one: string; many: string }
