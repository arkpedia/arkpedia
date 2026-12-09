import { optimizeAccountBase, type AccountOptimizerInput } from './accountOptimizer';
import { BaseNoteError } from './noteEnglish';
// An error of the optimizer's own crosses as its note, worded on the page; any other as its text.
self.onmessage = (event: MessageEvent<AccountOptimizerInput>) => {
  try {
    const result = optimizeAccountBase(event.data, (done, total, layout) => self.postMessage({ progress: { done, total, layout } }));
    self.postMessage({ result });
  } catch (error) { self.postMessage({ error: error instanceof BaseNoteError ? { line: error.line } : error instanceof Error ? { text: error.message } : { line: null } }); }
};
