import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import styles from './AvatarPicker.module.css';
import InfoPopover from '@/components/ui/InfoPopover';
import ProfileIcon, { isEndfieldOperator } from './ProfileIcon';
import { EDITION_NAME } from '@/lib/edition/editions';
import { usePageEdition } from '@/lib/edition/pageEdition';
import StyledSelect from '@/components/ui/StyledSelect';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { AVATAR_CATALOGUE, avatarCatalogue, saveProfileAvatar, useProfileAvatar } from '@/lib/account/profileAvatar';
import { useContentUrl } from '@/lib/content/context';
import { useNoticeText } from '@/components/community/notice';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_TEXT } from './strings';
import { accountNotice, type AccountNotice } from './accountNotice';

const GROUPS = ['operators', 'endfield', 'enemies', 'factions', 'baseSkill', 'items', 'others', 'all'] as const;
type Group = typeof GROUPS[number];
const group = (id: string): Group => /^(one|two|three|four|five|six)-star-icons\//.test(id) ? 'operators'
  : isEndfieldOperator(id) ? 'endfield'
  : id.startsWith('enemies-icons/') ? 'enemies' : /^(faction-icons|alliance-icons|nation-marks)\//.test(id) ? 'factions'
  : id.startsWith('base-skill-icons/') ? 'baseSkill' : /^(item-icons|material-icons)\//.test(id) ? 'items' : 'others';
/** The base facilities in the game's order, by the name the icon catalogue gives each (a record
 *  key), and the message that says it. An icon with no facility is listed last. */
const FACILITIES = {
  'Factory': 'factory', 'Trading Post': 'tradingPost', 'Power Plant': 'powerPlant', 'Control Center': 'controlCenter',
  'Reception Room': 'receptionRoom', 'Office': 'office', 'Workshop': 'workshop', 'Training Room': 'trainingRoom',
  'Dormitory': 'dormitory', 'Other base skills': 'other',
} as const;
const OTHER_FACILITY = 'Other base skills';
const facilityOrder: string[] = Object.keys(FACILITIES);
/** `head`: what heads the picker (the current picture and its title), kept on screen with the controls. */
export default function AvatarPicker({ head }: { head?: ReactNode }) {
  const edition = usePageEdition();
  const selected = useProfileAvatar();
  const sync = useCloudSync();
  const account = !!sync.remote;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const disabled = saving || sync.status === 'loading' || (account && !sync.remote?.profile);
  const [icons, setIcons] = useState<string[]>([]), [search, setSearch] = useState('');
  const [chosenCategory, setCategory] = useState<Group>();
  // The live catalogue can predate the first release with Endfield operators.
  const hasEndfield = useMemo(() => icons.some(isEndfieldOperator), [icons]);
  const category = chosenCategory ?? (edition === 'endfield' && hasEndfield ? 'endfield' : 'operators');
  const groups = GROUPS.filter(value => value !== 'endfield' || hasEndfield);
  const [limit, setLimit] = useState(60), [message, setMessage] = useState<AccountNotice | null>(null);
  const text = useSiteText(ACCOUNT_TEXT), notice = useNoticeText(ACCOUNT_TEXT);
  const [facilities, setFacilities] = useState<Record<string, string>>({});
  const catalogueUrl = useContentUrl()(AVATAR_CATALOGUE);
  useEffect(() => { let live = true; void avatarCatalogue(catalogueUrl).then(catalogue => { if (live) { setIcons(catalogue.icons); setFacilities(catalogue.facilities); } }).catch(() => { if (live) setMessage({ key: 'avatar.loadFailed' }); }); return () => { live = false; }; }, [catalogueUrl]);
  const matches = useMemo(() => {
    const result = icons.filter(id => (category === 'all' || group(id) === category) && id.toLowerCase().includes(search.toLowerCase()));
    return category === 'baseSkill' ? result.sort((a, b) => facilityOrder.indexOf(facilities[a] ?? OTHER_FACILITY) - facilityOrder.indexOf(facilities[b] ?? OTHER_FACILITY) || a.localeCompare(b, 'en')) : result;
  }, [icons, category, search, facilities]);
  const visible = matches.slice(0, limit);
  const sections = category === 'baseSkill' ? facilityOrder.map(facility => ({ facility, label: text(`avatar.facility.${FACILITIES[facility as keyof typeof FACILITIES]}`), icons: visible.filter(id => facilities[id] === facility) })).filter(section => section.icons.length)
    : [{ facility: '', label: '', icons: visible }];
  const choose = async (id: string | null) => {
    if (disabled) return;
    setSaving(true); setFailed(false); setMessage({ key: 'avatar.saving' });
    try {
      if (account) await sync.saveAvatar(id);
      else await saveProfileAvatar(id, catalogueUrl);
      setMessage({ key: account ? 'avatar.savedAccount' : 'avatar.savedBrowser' });
    } catch (error) { setFailed(true); setMessage(accountNotice(error, 'avatar.saveFailed')); }
    finally { setSaving(false); }
  };
  return <section className="avatar-picker" aria-label={text('avatar.region')}>
    {/* The heading, the note and the controls stay at the top of the dialog while the
        icons scroll under them (styles/core/account-navigation.css .avatar-picker-head). */}
    <div className="avatar-picker-head">
    {head}
    <div className={styles.description}><p role={failed ? 'alert' : 'status'}>{notice(message) || text(account ? 'avatar.chooseAccount' : 'avatar.chooseBrowser')}</p><InfoPopover label={text('avatar.aboutLabel')}><p>{text(account ? 'avatar.aboutAccount' : 'avatar.aboutBrowser')}</p></InfoPopover></div>
    <div className="avatar-picker-controls">
      <StyledSelect label={text('avatar.category')} value={category} onChange={value => { setCategory(value as Group); setLimit(60); }} options={groups.map(value => ({
        value, label: value === 'endfield' ? EDITION_NAME.endfield : text(`avatar.category.${value}`),
      }))} />
      <input aria-label={text('avatar.search')} placeholder={text('avatar.searchPlaceholder')} type="search" value={search} onChange={event => { setSearch(event.target.value); setLimit(60); }} />
      <button type="button" className="ghost btn-sm" disabled={disabled} onClick={() => void choose(null)}>{text('avatar.default')}</button>
    </div>
    </div>
    <p className="hint">{icons.length ? text('avatar.count', { count: matches.length, shown: matches.length.toLocaleString() }) : text('avatar.loading')}</p>
    {sections.map(section => <section className="avatar-picker-facility" key={section.facility} aria-label={section.label || undefined}>
      {section.label && <h4>{section.label}</h4>}
      <div className="avatar-picker-grid">{section.icons.map(id => {
        const name = id.split('/').pop()!.replace(/\.(webp|png)$/, '');
        return <button type="button" className="avatar-choice" disabled={disabled} key={id} aria-pressed={selected === id} aria-label={name} title={name} onClick={() => void choose(id)}><ProfileIcon id={id} size={48} /></button>;
      })}</div>
    </section>)}
    <LoadOnScroll shown={Math.min(limit, matches.length)} total={matches.length} onMore={() => setLimit(value => value + 60)} />
  </section>;
}
