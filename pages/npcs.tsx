import { useMemo, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { withContentPage } from '@/lib/content/server';
import { npcArtTable } from '@/lib/story/npcArtTable';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useNpcArchive, type NpcEntry } from '@/lib/story/npcArchive';
import { filterNpcs, NPC_DEFAULTS, npcSort, type NpcFilters } from '@/lib/story/npcFilters';
import { STORY_TEXT } from '@/components/story/strings';
import { NpcTile, NpcToolbar } from '@/components/story/NpcCatalogue';
import NpcArtDialog from '@/components/story/NpcArtDialog';

const PAGE = 48;

export default function NpcsPage() {
  const t = useSiteText(STORY_TEXT);
  const [attempt, setAttempt] = useState(0);
  const archive = useNpcArchive(true, attempt);
  const [filters, update] = useQueryRecord(NPC_DEFAULTS);
  const [visible, setVisible] = useState(PAGE);
  const [selected, select] = useState<NpcEntry>();
  const hold = useSwitchHold('npcs');
  const results = useMemo(() => archive && filterNpcs(archive.entries, filters), [archive, filters]);
  const change = (patch: Partial<NpcFilters>) => {
    // A search in the pinned toolbar should immediately show the new first result.
    const grid = hold.ref.current;
    if (grid && grid.getBoundingClientRect().top < 0) grid.scrollIntoView({ block: 'start', behavior: 'instant' });
    update(patch);
    setVisible(PAGE);
  };
  return <>
    <PageMeta title={t('npc.title')} description={t('npc.description')} path="/npcs" />
    <PageHeader slim stickyActions title={t('npc.title')} eyebrow={t('npc.eyebrow')}
      actions={<NpcToolbar filters={filters} change={change} hold={hold} entries={archive?.entries} count={results?.length} />} />
    <main>
      <div ref={hold.ref} style={hold.style} aria-busy={archive === undefined}>
        {!archive || !results ? archive === undefined ? <p className="hint" role="status">{t('npc.loading')}</p> :
          <div className="notice notice-danger">
            <p role="alert">{t('npc.error')}</p>
            <button type="button" className="ghost" onClick={() => setAttempt(n => n + 1)}>{t('people.retry')}</button>
          </div> : !results.length ? <div className="notice">
            <p role="status">{t('npc.empty')}</p>
            <button type="button" className="ghost" onClick={() => change(NPC_DEFAULTS)}>{t('npc.clear')}</button>
          </div> : <>
          <div className="grid op-card-grid" data-npcs="">
            {results.slice(0, visible).map(npc => <NpcTile key={npc.id} npc={npc} sort={npcSort(filters.sort)} onOpen={select} />)}
          </div>
          <LoadOnScroll shown={visible} total={results.length} onMore={() => setVisible(n => n + PAGE)} paused={!!selected} />
        </>}
      </div>
      {selected && archive && <NpcArtDialog npc={selected} archive={archive} onClose={() => select(undefined)} />}
    </main>
  </>;
}

export const getStaticProps = withContentPage('/npcs', async () => ({ props: {} }), {
  bundledWhenUnpublished: true, tables: { 'story-npc-art': npcArtTable },
});
