import { useContext } from 'react';
import { chooseSiteLanguage } from '@/lib/i18n/SiteLanguageProvider';
import { useLiveLanguages } from '@/lib/i18n/liveLanguages';
import { SOURCE_LANGUAGE } from '@/lib/i18n/siteText';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { CHROME_TEXT } from './strings';

/**
 * The reader's choice of language, in Settings. Drawn only once the site offers a language
 * besides English, or while a preview link is showing one, so a site with no translation
 * carries no control that does nothing.
 *
 * A language is listed under its own name: a reader looking for theirs may not read English.
 */
export default function LanguageSetting() {
  const t = useSiteText(CHROME_TEXT);
  const live = useLiveLanguages();
  const { lang, name, preview } = useContext(SiteTextContext);
  const previewing = preview && lang !== SOURCE_LANGUAGE && !live?.some(language => language.code === lang);
  if (!live?.length && !previewing) return null;
  const options = [
    // Its own name, like every other language's here: not a message to translate.
    { code: SOURCE_LANGUAGE, name: 'English' },
    ...(live ?? []).map(language => ({ code: language.code, name: language.name })),
    ...(previewing ? [{ code: lang, name: t('settings.languagePreview', { language: name ?? lang }) }] : []),
  ];
  return <>
    <p className="label-tag">{t('settings.language')}</p>
    <div className="site-language-options" role="group" aria-label={t('settings.language')}>
      {/* Pressing the language already on screen changes nothing: for a preview, choosing it
          would end the preview and leave English. */}
      {options.map(option => (
        <button key={option.code} type="button" className="filter-chip" lang={option.code} aria-pressed={option.code === lang}
          onClick={() => { if (option.code !== lang) chooseSiteLanguage(option.code); }}>{option.name}</button>
      ))}
    </div>
  </>;
}
