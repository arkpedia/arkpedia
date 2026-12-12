import { moveButtonFocus } from '@/lib/ui/moveButtonFocus';
import { useContext } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { CcbArea, CcbGlyph, CcbSeasonBanner } from './art';
import { ccbAreaName, ccbMapName, ccbSeasonShortName } from '@/lib/ccb/localization';
import { maximumRisk } from '@/lib/ccb/modifiers';
import type { BattleplanData } from '@/lib/ccb/types';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { CCB_TEXT } from './strings';
import styles from './Battleplan.module.css';

type Season = BattleplanData['seasons'][number];
type Map = Season['maps'][number];
const stageArt = (map: Map) => map.pic && map.logo ? { pic: map.pic, logo: map.logo } : null;
/** Seasons whose wide banner is already in the content release; later ones use the game's own shop banner. */
const PUBLISHED_SEASON_ART = 4;
const maxRisk = (map: Map) => maximumRisk(map.groups);

/** The season screen, flattened: every season and every battlefield is one press away. */
export default function SeasonHub({ seasons, season, map, onSeason, onMap }: { seasons: Season[]; season: Season; map: Map; onSeason: (id: string) => void; onMap: (id: string) => void }) {
  const t = useSiteText(CCB_TEXT);
  const { lang } = useContext(SiteTextContext);
  const main = season.maps.find(row => row.main) ?? season.maps[0];
  const mainArt = stageArt(main);
  const mainName = ccbMapName(main, lang);
  return <section id="ccb-battlefields" tabIndex={-1} className={styles.hub} aria-label={t('battlefields')}>
    <div className={styles.hubSeasons} onKeyDown={moveButtonFocus} role="group" aria-label={t('seasons')}>
      {seasons.map(row => <button type="button" key={row.id} className={`btn-bare ${styles.seasonTile}`} aria-pressed={row.id === season.id} onClick={() => onSeason(row.id)}>
        {row.number <= PUBLISHED_SEASON_ART ? <ContentImg src={`/content-art/${row.id}.webp`} alt="" width={160} height={90} /> : <CcbSeasonBanner id={row.id} />}
        <span><strong>{ccbSeasonShortName(row, lang)}</strong><span className={styles.tileMeta}>{t('seasonLabel', { number: row.number })}</span></span>
      </button>)}
    </div>
    <button type="button" className={`btn-bare ${styles.hubMain}`} aria-pressed={main.id === map.id} onClick={() => onMap(main.id)}>
      {mainArt ? <CcbArea id={mainArt.pic} className={styles.hubArt} /> : main.details?.preview && <ContentImg src={main.details.preview} alt="" className={styles.hubArt} />}
      <span className={styles.hubMainBand}>
        <span className={styles.hubPlace}><strong>{mainName}</strong>{lang !== 'zh-CN' && mainName !== main.originalName && <span lang="zh-CN" className={styles.mapOriginal}>{main.originalName}</span>}<span className={styles.tileMeta}>{t('permanent')} · {ccbAreaName(main, lang)}</span></span>
        {mainArt && <span className={styles.hex}><CcbGlyph kind="stagelogo" id={mainArt.logo} className={styles.hexLogo} /></span>}
      </span>
      <span className={styles.hubRisk}><span className={styles.kicker}>{t('maxRisk')}</span><b>{maxRisk(main)}</b></span>
    </button>
    <div className={styles.hubRotating} onKeyDown={moveButtonFocus} role="group" aria-label={t('rotating')}>
      <span className={styles.kicker}>{t('rotating')}</span>
      {season.maps.filter(row => !row.main).map(row => {
        const a = stageArt(row);
        return <button type="button" key={row.id} className={`btn-bare ${styles.siteTile}`} aria-pressed={row.id === map.id} onClick={() => onMap(row.id)}>
          {a && <CcbGlyph kind="stagelogo" id={a.logo} className={styles.siteLogo} />}
          <span className={styles.sitePlace}><strong>{ccbMapName(row, lang)}</strong><span className={styles.tileMeta}>{ccbAreaName(row, lang)}</span></span>
          <span className={styles.siteRisk}>▲{maxRisk(row)}</span>
        </button>;
      })}
    </div>
    <p className={styles.hubFoot}>{t('archiveNote', { first: Math.min(...seasons.map(row => row.number)), last: Math.max(...seasons.map(row => row.number)) })}</p>
  </section>;
}
