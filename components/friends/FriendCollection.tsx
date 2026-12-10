import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { OperatorPreview, type OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import SkinZoomOverlay from '@/components/skins/SkinZoomOverlay';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import XButton from '@/components/ui/XButton';
import type { FriendFile } from '@/lib/account/friendFile';
import type { FriendOperator, FriendSkin } from '@/lib/account/friendCatalogue';
import { matchesSearch } from '@/lib/search/searchNormalize';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { FRIENDS_TEXT } from './strings';
import styles from './Friends.module.css';

export default function FriendCollection({ friend, operators, skins, view, onClose, own = false, inline = false }: {
  friend: FriendFile; operators: FriendOperator[]; skins: FriendSkin[]; view: 'operators' | 'skins'; onClose: () => void; own?: boolean; inline?: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const text = useSiteText(FRIENDS_TEXT), names = useOfficialRecordNames();
  const whose = own ? 'own' : 'player';
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState('all');
  const [sort, setSort] = useState('built');
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  const [skin, setSkin] = useState<FriendSkin | null>(null);
  const closeSkin = useCallback(() => setSkin(null), []);
  useEffect(() => {
    if (!inline || !skin) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, [inline, skin]);
  const known = useMemo(() => new Map(operators.map(op => [op.name, op])), [operators]);
  const owned = useMemo(() => [...new Set(friend.account.operators)].map(name => known.get(name) ?? {
    name, rarity: 0, icon: '/essential-icons/Arkpedia.webp', className: null, skills: 0, modules: [],
  }).filter(op => matchesSearch(op.name, query) && (rarity === 'all' || String(op.rarity) === rarity))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'rarity' ? b.rarity - a.rarity || a.name.localeCompare(b.name)
      : (friend.roster[b.name]?.elite ?? -1) - (friend.roster[a.name]?.elite ?? -1)
        || (friend.roster[b.name]?.level ?? -1) - (friend.roster[a.name]?.level ?? -1) || b.rarity - a.rarity || a.name.localeCompare(b.name)),
    [friend, known, query, rarity, sort]);
  const outfits = useMemo(() => {
    const catalogue = new Map(skins.map(outfit => [outfit.id, outfit]));
    return [...new Set(friend.account.skins)].map(id => catalogue.get(id) ?? { id, name: id, model: null, series: '', image: null })
      .filter(outfit => matchesSearch(`${outfit.name} ${outfit.model ?? ''} ${outfit.series}`, query))
      .sort((a, b) => (a.model ?? '').localeCompare(b.model ?? '') || a.name.localeCompare(b.name));
  }, [friend.account.skins, skins, query]);
  useEffect(() => {
    if (inline) return;
    const element = modal.current!;
    const focus = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    return () => { element.close(); document.body.style.overflow = overflow; focus?.focus({ preventScroll: true }); };
  }, [inline]);
  const heading = text(`collection.heading.${view}`, { name: friend.account.doctor ?? text('player') });
  const content = <>
      {!inline && <div className={styles.dialogHead}><h2 className="entity-title">{heading}</h2><XButton onClick={onClose} label={text(`collection.close.${whose}.${view}`)} /></div>}
        <div className={styles.filters}>
          <SearchInput label={text(`collection.search.${whose}.${view}`)} placeholder={text(`collection.placeholder.${view}`)} value={query} onChange={setQuery} />
          {view === 'operators' && <>
            <StyledSelect label={text('collection.rarity')} value={rarity} onChange={setRarity} options={[{value:'all',label:text('collection.rarityAll')}, ...[6,5,4,3,2,1].map(n=>({value:String(n),label:text('collection.rarityOption', { count: n })}))]} />
            <StyledSelect label={text('collection.sort')} value={sort} onChange={setSort} options={[{value:'built',label:text('collection.sortBuilt')},{value:'rarity',label:text('collection.sortRarity')},{value:'name',label:text('collection.sortName')}]} />
          </>}
        </div>
        <div className={styles.collection} tabIndex={0} aria-label={text(`collection.label.${whose}.${view}`)}>
          {view === 'operators' ? <div className={styles.operatorGrid}>
            {owned.map(op => {
              const build = friend.roster[op.name];
              const summary = build ? text('collection.build', { elite: build.elite, level: build.level, rank: build.skillLevel }) : text('collection.buildMissing');
              const name = names.operatorName(op.name);
              return <button key={op.name} type="button" className={`btn-bare lift ${styles.operator}`} disabled={op.rarity < 1 || op.rarity > 6} aria-haspopup="dialog" aria-label={text('collection.operator', { operator: name, summary })}
                onClick={() => setPreview({name:op.name,rarity:op.rarity,icon:op.icon,build,rosterContext:true})}>
                <span className={styles.buildMarks}>
                  {build ? <><ContentImg src={`/profile-ui/elite_${build.elite}.webp`} alt={text('collection.elite', { elite: build.elite })} /><span>{withSlots(text('collection.level', { level: slot('level') }), { level: <b>{build.level}</b> })}</span>
                    {build.potential != null && <ContentImg src={`/profile-ui/potential_${build.potential - 1}_small.webp`} alt={text('collection.potential', { potential: build.potential })} />}</> : <span>{text('collection.buildUnknown')}</span>}
                </span>
                <span className={styles.portrait} data-rarity={op.rarity}><ContentImg src={op.icon} alt="" /></span>
                <span className={styles.operatorName}>{name}</span>
                <span className={styles.skills}>
                  {build && Array.from({length:Math.max(op.skills, ...Object.keys(build.masteries).map(i=>Number(i)+1), 0)}, (_, i) => <span key={i} title={build.masteries[i] ? text('collection.skillMastery', { skill: i + 1, mastery: build.masteries[i] }) : text('collection.skillRank', { skill: i + 1, rank: build.skillLevel })}>
                    <small>S{i+1}</small>{build.masteries[i] ? <ContentImg src={`/essential-icons/M${build.masteries[i]}.webp`} alt={text('collection.skillMasteryIcon', { skill: i + 1, mastery: build.masteries[i] })} /> : <b>{build.skillLevel}</b>}
                  </span>)}
                </span>
                <span className={styles.modules}>{build && Object.entries(build.modules ?? {}).map(([index, stage]) => {
                  const mod = op.modules.find(module => module.index === Number(index));
                  return <span key={index} title={text('collection.moduleStage', { module: mod?.label ?? text('collection.module', { number: Number(index) + 1 }), stage: stage + 1 })}>
                    {mod?.mark && <ContentImg src={mod.mark} alt={mod.label} />}<small>{mod?.label.split('-').pop() ?? text('collection.moduleShort', { number: Number(index) + 1 })}<b>{stage+1}</b></small>
                  </span>;
                })}</span>
              </button>;
            })}
            {!owned.length && <p className="hint">{text('collection.noOperators')}</p>}
          </div> : <div className={styles.skinGrid}>
            {outfits.map(outfit => <button type="button" key={outfit.id} data-skin-id={outfit.id} className={`btn-bare lift ${styles.skin}`} aria-haspopup="dialog" onClick={() => setSkin(outfit)} disabled={!outfit.image}>
              <span>{outfit.image ? <ContentImg src={outfit.image} alt="" /> : <small>{text('collection.artUnavailable')}</small>}</span>
              <b>{outfit.model != null ? names.operatorName(outfit.model) : text('collection.unknownOperator')}</b><span>{names.outfitName({ name: outfit.name, model: outfit.model, skinId: outfit.id })}</span>
            </button>)}
            {!outfits.length && <p className="hint">{text('collection.noSkins')}</p>}
          </div>}
        </div>
      {/* Keep the gallery mounted, and keep the overlay inside a friend's native dialog top layer. */}
      {skin?.image && (() => {
        const viewable = outfits.filter((o) => !!o.image);
        const idx = viewable.findIndex((o) => o.id === skin.id);
        const canCycle = idx >= 0 && viewable.length > 1;
        return <SkinZoomOverlay image={skin.image} name={text('collection.skinName', { operator: skin.model != null ? names.operatorName(skin.model) : text('collection.unknownOperator'), skin: names.outfitName({ name: skin.name, model: skin.model, skinId: skin.id }) })}
          onPrev={canCycle ? () => setSkin(viewable[(idx - 1 + viewable.length) % viewable.length]) : undefined}
          onNext={canCycle ? () => setSkin(viewable[(idx + 1) % viewable.length]) : undefined}
          positionLabel={canCycle ? `${idx + 1} / ${viewable.length}` : undefined}
          voiceOperator={skin.model ?? undefined} dynamic={skin.dynamic ?? null} alternate={skin.alternate ?? null} onClose={closeSkin} />;
      })()}
  </>;
  return <>
    {inline ? <div className={styles.inline}>{content}</div> : <dialog ref={modal} className={styles.dialog} aria-label={heading} onCancel={event => {
      event.preventDefault(); if (skin) setSkin(null); else onClose();
    }} onClick={event => {
      if (event.target !== modal.current) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    }}>
      {content}
    </dialog>}
    {preview && <OperatorPreview item={preview} onClose={closePreview} nativeModal />}
  </>;
}
