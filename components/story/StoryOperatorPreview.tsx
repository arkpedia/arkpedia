import { useEffect, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import type { OperatorPreview, OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { operatorPose } from './PeopleProfile';
import { STORY_TEXT } from './strings';
import styles from './People.module.css';

// Keep the full operator panel on demand. If its bundle cannot load, show
// the same pose as the header and retry the import on the next opening.
export default function StoryOperatorPreview({ item, onClose }: { item: OperatorPreviewItem; onClose: () => void }) {
  const [slow, setSlow] = useState(false);
  const [preview, setPreview] = useState<typeof OperatorPreview | null>();
  const [failed, setFailed] = useState(false);
  const t = useSiteText(STORY_TEXT);
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => setSlow(true), 250);
    import('@/components/operators/OperatorPreview').then(
      ({ OperatorPreview }) => { if (active) setPreview(() => OperatorPreview); },
      () => { if (active) setPreview(null); },
    ).finally(() => window.clearTimeout(timer));
    return () => { active = false; window.clearTimeout(timer); };
  }, []);
  const Preview = preview;
  if (Preview) return <Preview item={item} nativeModal onClose={onClose} />;
  if (Preview === undefined && !slow) return null;
  const src = item.icon && operatorPose(item.icon);
  return <ImportDialog className="account-dialog-fit" title={item.name} onClose={onClose}>
    {Preview === undefined && <span role="status">{t('people.loadingProfile')}</span>}
    {src && !failed ? <ContentImg src={src} alt={item.name} className={styles.fallbackPose} onError={() => setFailed(true)} />
      : <p role="status">{t('npc.failed')}</p>}
  </ImportDialog>;
}
