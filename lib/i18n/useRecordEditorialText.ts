import { useCallback, useContext } from 'react';
import { recordEditorialKey, type RecordEditorialFeature } from './recordEditorialText';
import { SOURCE_LANGUAGE } from './siteText';
import { SiteTextContext } from './useSiteText';

export function useRecordEditorialText(feature: RecordEditorialFeature) {
  const { lang, pack, index } = useContext(SiteTextContext);
  return useCallback((id: string, field: string, english: string) => {
    const key = recordEditorialKey(feature, id, field, english);
    const value = pack?.[key];
    index?.record('site', key, english, value ?? '', value ?? english);
    return { text: value || english, lang: value ? lang : lang === SOURCE_LANGUAGE ? undefined : SOURCE_LANGUAGE };
  }, [feature, lang, pack, index]);
}
