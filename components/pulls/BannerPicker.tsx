import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import { useId, useState } from 'react';
import type { UpcomingBanner } from '@/lib/pulls/pulls';
import type { BannerOdds } from '@/lib/pulls/probability';
import styles from '@/styles/pulls/pulls-workspace.module.css';
import { ContentImg } from '@/components/content/ContentImage';
import { formatDayMonth, pullTiming } from '@/lib/pulls/format';
import SearchInput from '@/components/ui/SearchInput';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';

export default function BannerPicker({ banners, selected, odds, onAdd }: {
  banners: UpcomingBanner[]; selected: string[]; odds: Record<string, BannerOdds>; onAdd: (banner: UpcomingBanner) => void;
}) {
  const text = useSiteText(PULLS_TEXT);
  const timingLabel = useTimingLabel();
  const locale = useSiteLocale();
  const dateId = useId();
  const [search, setSearch] = useState('');
  const matches = banners.filter(b => `${b.name} ${b.event ?? ''} ${b.announcedEventName ?? ''} ${b.announcedBannerName ?? ''} ${b.sixStars.join(' ')} ${odds[b.name]?.operators.map(op => op.name).join(' ') ?? ''}`.toLowerCase().includes(search.toLowerCase().trim()));
  return <div className={styles.chooser}>
    <SearchInput label={text('picker.search')} placeholder={text('picker.searchPlaceholder')} value={search} onChange={setSearch} />
    <div className={styles.bannerChoices}>
      {matches.map((banner, index) => {
        const added = selected.includes(banner.name);
        const operators = odds[banner.name]?.operators.filter(op => op.kind === 'featured' && op.rarity === 6) ?? [];
        const dates = [text('dates.range', { start: formatDayMonth(banner.start, locale), end: formatDayMonth(banner.end, locale) }), timingLabel(pullTiming(banner))].join(' · ');
        const names = operators.length ? operators.map(op => op.name).join(' · ') : banner.sixStars.join(' · ');
        return <button type="button" key={banner.name} className={`btn-bare pick-card ${styles.bannerChoice}`} onClick={() => { if (!added) onAdd(banner); }} aria-disabled={added} aria-describedby={`${dateId}-${index}`} aria-label={text(added ? 'picker.added' : 'picker.add', { banner: names || bannerDisplayName(banner.name) })}>
          <span className={styles.pickerPortraits}>{operators.filter(op => op.icon).slice(0, 2).map(op => (
            <ContentImg key={op.name} src={op.icon!} alt="" width="68" height="68" />
          ))}</span>
          <span className={styles.pickerCopy}><strong>{names || bannerDisplayName(banner.name)}</strong><small>{banner.globalLineupPending ? text(banner.server && banner.server !== 'en' ? 'show.unknown' : 'picker.awaitingLineup') : banner.announcedEventName ?? bannerDisplayName(banner.name).replace(/^\[[^\]]*\]\s*/, '')}</small><small id={`${dateId}-${index}`}>{dates}</small></span>
          <span className={styles.pickerAdd} aria-hidden="true">{added ? '✓' : '+'}</span>
        </button>;
      })}
      {!matches.length && <p className={styles.empty}>{text('picker.none')}</p>}
    </div>
  </div>;
}
