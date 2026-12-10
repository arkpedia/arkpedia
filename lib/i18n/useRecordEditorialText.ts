import { useCallback, useContext } from 'react';
import { recordEditorialKey, type RecordEditorialFeature } from './recordEditorialText';
import { SOURCE_LANGUAGE } from './siteText';
import { SiteTextContext } from './useSiteText';

export function useRecordEditorialText(feature: RecordEditorialFeature) {
  const { lang, pack } = useContext(SiteTextContext);
  return useCallback((id: string, field: string, english: string) => {
    const value = pack?.[recordEditorialKey(feature, id, field, english)];
    return { text: value || english, lang: value ? lang : lang === SOURCE_LANGUAGE ? undefined : SOURCE_LANGUAGE };
  }, [feature, lang, pack]);
}
