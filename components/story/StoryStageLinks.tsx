import Link from 'next/link';
import { stageHref } from '@/lib/stages/stageLinks';
import { storyStageLinks } from '@/lib/story/storyStageLinks';
import { useStoryWords } from './useStoryWords';
import styles from './ChapterDialog.module.css';

export function StoryStageLinks({ chapter, match }: { chapter:string; match?:string }) {
  const { t } = useStoryWords();
  const links = storyStageLinks(chapter);
  if (!links.length) return null;
  const variants = new Map<string,number>();
  return <details className={styles.stages} data-story-stages={chapter} open={!!match}>
    <summary>{t('chapter.stagePages')}</summary>
    <ul>
      {links.map(([code, slug, name]) => {
        const number = (variants.get(code) ?? 0) + 1;
        variants.set(code, number);
        const label = name ? code + ' · ' + number : code;
        return <li key={slug}><Link prefetch={false} href={stageHref(slug, false)} data-stage-slug={slug}
          data-story-match={match === slug || undefined} title={name}
          aria-label={t('chapter.stagePage', { code:name ? label + ' · ' + name : code })}>{label}</Link></li>;
      })}
    </ul>
  </details>;
}
