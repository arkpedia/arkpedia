import { useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import ImportDialog from '@/components/account/ImportDialog';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { operatorHref } from '@/lib/operators/operatorHref';
import { eventPanelHref, eventReferences, furnitureEventHref, relatedEventName, relatedOperatorName } from '@/lib/story/relatedLinks';
import { chapterTerminal, relatedMenu } from '@/lib/story/relatedMenus';
import type { Section } from '@/lib/story/storyChapters';
import { writingSections } from '@/lib/story/writingGroups.mjs';
import { useStoryWords } from './useStoryWords';
import styles from './StoryRelatedLinks.module.css';
import utility from './StoryUtility.module.css';

const StoryWritings = dynamic(() => import('./StoryWritings'));

function ChapterReferences({ id }: { id: string }) {
  const { t } = useStoryWords();
  const names = useOfficialRecordNames();
  const event = eventReferences(id);
  const menu = relatedMenu(id);
  const links = [];
  for (const panel of ['pvs', 'medals'] as const) {
    if (!event?.[panel]) continue;
    links.push(<Link key={panel} prefetch={false} href={eventPanelHref(event.name, panel)}
      className={styles.link} title={names.eventName(event.name)}>
      {t(`related.${panel}`)}<span aria-hidden="true">→</span>
    </Link>);
  }
  // These are reference menus, not episode links. They never mark story
  // progress or embed a player. Galleries and videos share one chapter URL.
  const external = (href: string, label: string) => <a key={href} href={href} target="_blank"
    rel="noopener noreferrer" className={styles.link}>
    {label} · {t('chapter.timo')}<span aria-hidden="true">↗</span>
  </a>;
  if (menu) {
    const watch = t(menu.trailers ? 'related.trailers' : menu.after ? 'related.both' : 'related.before');
    links.push(external(menu.href, menu.galleries ? watch + ' · ' + t('related.gallery') : watch));
  }
  if (id === 'main_17') links.push(external(chapterTerminal, t('related.terminal')));
  if (links.length < 2) return links[0] ?? null;
  return <details className={styles.collection} data-story-references={id}>
    <summary>{t('related.links')}</summary>
    <div>{links}</div>
  </details>;
}

export function StoryRelatedLinks({ id, sections }: { id: string; sections: Section[] }) {
  const { t } = useStoryWords();
  const names = useOfficialRecordNames();
  const [open, setOpen] = useState(false);
  const operator = relatedOperatorName(id);
  const event = relatedEventName(id);
  if (operator) return <Link prefetch={false} href={operatorHref(operator, 'files')} className={styles.link}>
    {t('related.files', { name: names.operatorName(operator) })}<span aria-hidden="true">→</span>
  </Link>;
  return <>
    {Object.hasOwn(writingSections, id) && <button type="button" className={`btn-bare ${styles.link}`}
      aria-haspopup="dialog" onClick={click => {
        click.currentTarget.focus({ preventScroll: true });
        setOpen(true);
      }}>{t('writing.title')}</button>}
    {event && <Link prefetch={false} href={furnitureEventHref(event)} className={styles.link}
      title={names.eventName(event)}>
      {t('related.event')}<span aria-hidden="true">→</span>
    </Link>}
    <ChapterReferences id={id} />
    {open && createPortal(
      <ImportDialog title={t('writing.title')} className={`${utility.dialog} ${utility.reference}`} onClose={() => setOpen(false)}>
        <StoryWritings id={id} sections={sections} />
      </ImportDialog>, document.body,
    )}
  </>;
}
