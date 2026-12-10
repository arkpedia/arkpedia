import { OperatorFile } from '@/lib/operators/operatorStats';
import styles from './OperatorDetails.module.css';
import OperatorStatModifiers from './OperatorStatModifiers';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

export default function OperatorFilesPanel({ files }: { files: OperatorFile[] }) {
  const text = useSiteText(OPERATOR_TEXT);
  return (
    <section className={styles.files} aria-label={text('files.title')}>
      <h2>{text('section.files')}</h2>
      {files.map(file => (
        <details key={file.section} className={styles.file}>
          <summary>
            <span className={styles.fileHeading}>{file.section}</span>
            <span className={styles.unlock}><OperatorStatModifiers text={file.unlock} /></span>
          </summary>
          <div className={styles.fileText}>{file.description}</div>
        </details>
      ))}
    </section>
  );
}
