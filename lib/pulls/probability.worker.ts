import { calculateOdds } from './exactProbability';
import { OddsError, type OddsErrorKind, type OddsRequest } from './probability';
/** Answers `{ result }`, or `{ error }` as a kind the page words (OddsErrorKind). */
self.onmessage = (event: MessageEvent<OddsRequest>) => {
  try { self.postMessage({ result: calculateOdds(event.data) }); }
  catch (error) { self.postMessage({ error: (error instanceof OddsError ? error.kind : 'unknown') satisfies OddsErrorKind }); }
};
