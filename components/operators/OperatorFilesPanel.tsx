import { OperatorFile } from '@/lib/operators/operatorStats';
import { operatorAddress, operatorSourceLanguage } from '@/lib/i18n/operatorAddress';
import type { OperatorStoryLookups } from '@/lib/i18n/useOperatorStory';
import styles from './OperatorDetails.module.css';
import OperatorStatModifiers from './OperatorStatModifiers';
import { renderGameText } from '../ui/HighlightedText';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

/** `story` prints each file in the reader's client's words where it paired (useOperatorStory). */
/** `unlock` words a file's unlock line in the reader's language (useRecordLineWords). */
export default function OperatorFilesPanel({ files, story, unlock }: { files: OperatorFile[]; story: OperatorStoryLookups; unlock: (english: string) => string }) {
  const text = useSiteText(OPERATOR_TEXT);
  return (
    <section className={styles.files} aria-label={text('files.title')}>
      <h2>{text('section.files')}</h2>
      {files.map(file => {
        const shown = story.file(file);
        return (
          <details key={file.section} className={styles.file}>
            <summary>
              <span className={styles.fileHeading} lang={shown.titleLang ?? shown.lang}>{shown.title}</span>
              <span className={styles.unlock}><OperatorStatModifiers text={unlock(file.unlock)} /></span>
            </summary>
            <div className={styles.fileText} lang={shown.lang ?? operatorSourceLanguage(shown.text)}>{renderGameText(operatorAddress(shown.text, shown.lang))}</div>
          </details>
        );
      })}
    </section>
  );
}
