import { useCallback, useEffect, useState } from 'react';

/**
 * True for the one render a reader's edit produces, so a mark can tell that edit from the same
 * value arriving another way (storage, an import): call `press` in the handler, beside the
 * state it changes.
 */
export function usePressed(): [boolean, () => void] {
  const [pressed, setPressed] = useState(false);
  useEffect(() => { if (pressed) setPressed(false); }, [pressed]);
  return [pressed, useCallback(() => setPressed(true), [])];
}
