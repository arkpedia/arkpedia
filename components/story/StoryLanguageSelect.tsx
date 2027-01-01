import StyledSelect from '@/components/ui/StyledSelect';
import { isStoryLanguage, storyLanguages, storyLanguageTags } from '@/lib/story/storyLanguages';
import { useStoryLanguagePreference } from '@/lib/story/useStoryLanguagePreference';
import { useStoryWords } from './useStoryWords';
import styles from './StoryLanguageSelect.module.css';

/** A title selection in the library only loads metadata. Show where the
 * actual translation will come from before the reader chooses a language. */
export default function StoryLanguageSelect({ shelf = false }: { shelf?: boolean }) {
  const { t } = useStoryWords();
  const { language, selectLanguage } = useStoryLanguagePreference();
  const label = t('reader.storyLanguage');
  const options = storyLanguages.map(value => ({
    value, label:t(`reader.${value}`), group:t('reader.languageInfo'), tag:storyLanguageTags[value],
  }));
  return <StyledSelect className={shelf ? styles.shelf : styles.chapter} align="end"
    label={label} value={language} options={options} menuMinWidth={290}
    renderValue={option => <><span className={styles.name}>{label}</span><span lang={option.tag}>{option.label}</span></>}
    renderOption={option => <span lang={option.tag}>{option.label}</span>}
    onChange={value => { if (isStoryLanguage(value)) selectLanguage(value); }} />;
}
