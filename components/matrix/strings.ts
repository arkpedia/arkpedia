import { defineText } from '@/lib/i18n/siteText';

/**
 * The Holographic Combat Matrix page's own text: its picking screens, the indicator board and
 * the score. Stage, batch and indicator names and texts are the game's and come from the data;
 * a batch Global has not run is shown in the original Chinese.
 */
export const MATRIX_TEXT = defineText('matrix', 'Holographic Combat Matrix', {
  title: 'Holographic Combat Matrix',
  eyebrow: 'Simulation Training // Holographic Combat Matrix',
  description: 'Pick a batch and a stage of the Holographic Combat Matrix, choose its base and extra indicators, and see the score against the medal thresholds.',
  loading: 'Loading the Holographic Combat Matrix…',
  loadError: 'The Holographic Combat Matrix could not load.',
  stagesJump: 'Stages',
  batches: 'Batches',
  batch: 'Batch #{number}',
  // The stages section of one batch, for a screen reader.
  batchStages: 'Batch #{number}: Stages',
  batchName: 'Combat Simulation',
  // A stage tile's best score: "60 Score max".
  scoreMax: 'Score max',
  // The board of one stage, for a screen reader: "{stage}: indicators".
  indicators: '{stage}: indicators',
  base: 'Base',
  extra: 'Extra',
  fixed: 'FXD',
  fixedHint: 'Fixed: always part of the stage',
  or: 'OR',
  orHint: 'Alternatives: one of these',
  condition: 'Condition',
  noExtra: 'No extra indicators selected.',
  score: 'Score',
  clear: 'Clear extra indicators',
  thresholds: 'Conclude scored at {medal} to obtain a medal; at {plated} a trimmed medal',
  medal: 'Medal',
  trimmed: 'Trimmed medal',
  maximum: 'of {count}',
  unofficial: 'Global has not run this batch: names and indicator texts are shown in the original Chinese.',
});
