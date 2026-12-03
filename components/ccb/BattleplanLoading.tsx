import { CCB_TEXT as T } from './strings';
import { MATRIX_TEXT } from '@/components/matrix/strings';
import styles from './BattleplanLoading.module.css';

export default function BattleplanLoading({ retry, mode = 'ccb' }: { retry?: () => void; mode?: 'ccb' | 'matrix' }) {
  const matrixMode = mode === 'matrix';
  const loadingText = matrixMode ? MATRIX_TEXT.loading : T.loading;
  const errorText = matrixMode ? MATRIX_TEXT.loadError : 'The battleplan could not load.';
  return <main className={styles.workspace}>
    <div className={`panel ${styles.loading}`}>
      <p role={retry ? 'alert' : 'status'}>{retry ? errorText : loadingText}</p>
      {retry && <button type="button" className="ghost btn-sm" onClick={retry}>Try again</button>}
    </div>
  </main>;
}
