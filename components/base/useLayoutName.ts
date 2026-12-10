import { useCallback } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { BASE_TEXT } from './strings';

/** A layout's name by its id (lib/base/accountOptimizer.ts optimizerLayouts, baseConfig.ts BASE_PRESETS). */
export function useLayoutName(): (id: string) => string {
  const t = useSiteText(BASE_TEXT);
  return useCallback(id => {
    const key = `layout.${id}`;
    return Object.hasOwn(BASE_TEXT.messages, key) ? t(key as keyof typeof BASE_TEXT.messages) : id;
  }, [t]);
}
