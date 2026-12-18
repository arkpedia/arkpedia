import { useContext, useEffect, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { ContentContext, useContentUrl } from '@/lib/content/context';
import { obtainedMedal, type Medal, type MedalSet, type OwnedMedal } from '@/lib/account/medals';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { officialNameLanguage } from '@/lib/i18n/officialRecordNames';
import { loadOfficialMedalText, medalWords, officialMedalTextPath, type OfficialMedalText } from '@/lib/account/officialMedalText';
import { ACCOUNT_TEXT } from './strings';
import styles from './MedalCollectionDialog.module.css';

export function useOfficialMedalText() {
  const url = useContentUrl();
  const { lang } = useContext(SiteTextContext);
  const language = officialNameLanguage(lang);
  const officialSource = language ? url(officialMedalTextPath(language)) : null;
  const [localized, setLocalized] = useState<{ url: string; text: OfficialMedalText } | null>(null);
  const official = localized?.url === officialSource ? localized.text : null;
  useEffect(() => {
    if (!officialSource || !language) return;
    let active = true;
    loadOfficialMedalText(officialSource, language).then(text => {
      if (active) setLocalized(text ? { url: officialSource, text } : null);
    });
    return () => { active = false; };
  }, [officialSource, language]);
  return official;
}

export function MedalIcon({ medal, owned }: { medal: Medal; owned: boolean }) {
  const [broken, setBroken] = useState(false);
  const text = useSiteText(ACCOUNT_TEXT);
  useEffect(() => setBroken(false), [medal.icon]);
  return <span className={`${styles.icon}${owned ? '' : ` ${styles.unowned}`}`}>
    {medal.icon && !broken ? <ContentImg src={medal.icon} alt="" onError={() => setBroken(true)} /> : <span aria-label={text('medals.artUnavailable')}>◇</span>}
  </span>;
}
/** A newly introduced catalogue may fall back from an older content release. Keep
 * its explicitly pinned background at the commit that actually contains the file. */
function Background({ src, name, lang, onError }: { src: string; name: string; lang?: string; onError: () => void }) {
  const release = useContext(ContentContext), text = useSiteText(ACCOUNT_TEXT);
  const pin = src.match(/^https:\/\/raw\.githubusercontent\.com\/arkpedia\/arkpedia-image-assets\/([a-f0-9]{40})\//)?.[1];
  const artRelease = pin ? { release: release?.release ?? 'medal-art', baseUrl: release?.baseUrl ?? '', assets: { ...release?.assets, 'arkpedia-image-assets': pin } } : release;
  return <ContentContext.Provider value={artRelease}><ContentImg className={styles.background} src={src} lang={lang} alt={text('medals.background', { set: name })} onError={onError} /></ContentContext.Provider>;
}
/** Coordinates use the game's bottom-left origin and the icon's original sprite crop. */
export function SetArtwork({ set, medals, owned, fullCollection, official, sourceLanguage }: {
  sourceLanguage?: 'en' | 'zh-CN';
  set: MedalSet; medals: ReadonlyMap<string, Medal>; official: OfficialMedalText | null;
} & ({ owned: ReadonlyMap<string, OwnedMedal>; fullCollection: boolean } | { preview: true; owned?: never; fullCollection?: never })) {
  const [broken, setBroken] = useState(false);
  const text = useSiteText(ACCOUNT_TEXT);
  const layout = set.layout;
  const setName = medalWords(official?.sets, set.id)?.name;
  return <div className={layout ? styles.canvas : styles.cluster} style={layout ? { aspectRatio: `${layout.width} / ${layout.height}` } : undefined}>
    {set.background && layout && !broken && <Background src={set.background} name={setName ?? set.name} lang={setName ? official?.lang : sourceLanguage} onError={() => setBroken(true)} />}
    {set.medals.map(id => {
      const base = medals.get(id)!;
      const medal = base.advanced && (!owned || owned.has(base.advanced)) ? medals.get(base.advanced) ?? base : base;
      const position = layout?.positions.find(p => p.id === id);
      const size = medal.size ?? base.size;
      const height = size?.height ?? (base.rarity.startsWith('T3') ? 249 : base.rarity.startsWith('T2') ? 180 : 114);
      const width = size?.width ?? height * 0.88;
      const style = layout && position ? { left: `${(position.x + (size?.x ?? 0)) / layout.width * 100}%`, top: `${(1 - (position.y + (size?.y ?? 0)) / layout.height) * 100}%`, width: `${width / layout.width * 100}%`, height: `${height / layout.height * 100}%` } : undefined;
      const name = medalWords(official?.medals, base.id)?.name;
      const label = name ?? base.name;
      const earned = owned && !!obtainedMedal(base, owned);
      const title = owned ? text('medals.medalState', { medal: label, state: text(earned ? 'medals.obtained' : fullCollection ? 'medals.unobtained' : 'medals.notInImport') }) : label;
      return <span className={layout ? styles.placed : undefined} key={id} lang={name ? official?.lang : sourceLanguage} data-medal-id={id} style={style} title={title}>
        <MedalIcon medal={medal} owned={earned ?? true} />
      </span>;
    })}
  </div>;
}
