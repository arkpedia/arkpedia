import { ContentImg } from '@/components/content/ContentImage';
import type { UpdateContent } from '@/lib/site-updates/types';
import styles from './SiteUpdate.module.css';
import SiteUpdateText from './SiteUpdateText';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { SITE_UPDATES_TEXT } from './strings';

export default function SiteUpdateContent({ content, preview = false }: { content: UpdateContent; preview?: boolean }) {
  const t = useSiteText(SITE_UPDATES_TEXT);
  return <div className={styles.content}>
    {content.body.split(/\n\s*\n/).filter(Boolean).map((part, index) => <p key={index} lang={content.bodyLang}><SiteUpdateText text={part} newTab /></p>)}
    {content.images.map(({ src, alt, altLang, device }, index) => {
      if (!src) return null;
      const image = <ContentImg src={src} alt={alt} lang={altLang} alreadyPinned />;
      return <figure key={index} data-device={preview ? 'all' : device} className={styles.image}>
        {preview ? image : <a href={src} target="_blank" rel="noreferrer" aria-label={t('content.openImage', { alt })}>{image}</a>}
        {preview && device !== 'all' && <figcaption className="hint">{device === 'desktop' ? t('content.desktop') : t('content.mobile')}</figcaption>}
      </figure>;
    })}
  </div>;
}
