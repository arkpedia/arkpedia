export function approvePilotRelease(options: {
  repository: string;
  runId: number | string;
  source: string;
  github: (path: string) => Promise<unknown>;
}): Promise<{ approved: boolean; repository: string; source: string; checkRun: number; checkJob: number; mode: 'validated' | 'exact-tree-reuse' }>;
