import { useState } from 'react';
import Image from '@/components/content/ContentImage';
import InfoIcon from '@/components/ui/InfoIcon';
import InfoPopover from '@/components/ui/InfoPopover';
import NumberInput from '@/components/ui/NumberInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect, { ChevronGlyph } from '@/components/ui/StyledSelect';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { getMaterialIconPath } from '@/lib/operators/operatorIconPaths';
import { formatDayMonth, formatDayMonthYear, formatDollars, formatNumber, formatOneDecimal } from '@/lib/pulls/format';
import { MAX_PRICE_CENTS, packOriginite, packValue, type packIncome, type PackChoices, type PlannedPack } from '@/lib/pulls/paidPacks';
import { ORUNDUM_PER_ORIGINITE, ORUNDUM_PER_PULL } from '@/lib/pulls/pulls';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import PackPreview from './PackPreview';
import { RewardAmount } from './RewardAmount';
import { PULLS_TEXT } from './strings';
import styles from './PaidPacks.module.css';

type Summary = { total: ReturnType<typeof packIncome>; useOP: boolean };

export function WalletDamage({ total, useOP, mode = 'summary', signIns = 0 }: Summary & { signIns?: number; mode?: 'summary' | 'included' | 'planned' }) {
  const calculation = mode !== 'summary';
  const text = useSiteText(PULLS_TEXT);
  const ordinary = total.permits + (total.orundum + (useOP ? total.originitePrime * ORUNDUM_PER_ORIGINITE : 0)) / ORUNDUM_PER_PULL;
  const general = {
    summary: ['packs.oneGeneral', 'packs.general'],
    included: ['calc.paidOne', 'calc.paid'],
    upfront: ['calc.upfrontOne', 'calc.upfront'],
    planned: ['calc.plannedOne', 'calc.planned'],
  } as const;
  const payouts = [
    !useOP && total.originitePrime > 0 && text(calculation ? 'calc.unconverted' : 'packs.originite', { count: formatNumber(total.originitePrime) }),
    ordinary > 0 && text(general[mode === 'included' && signIns ? 'upfront' : mode][ordinary === 1 ? 0 : 1], { count: formatOneDecimal(ordinary) }),
    signIns > 0 && (signIns === 1 ? text('calc.signIn') : text('calc.signIns', { count: signIns })),
    total.bannerPulls > 0 && (total.bannerPulls === 1 ? text(calculation ? 'calc.restrictedOne' : 'packs.oneLimited')
      : text(calculation ? 'calc.restricted' : 'packs.limited', { count: total.bannerPulls })),
    !calculation && total.missingPrice && text('packs.missing'),
  ].filter(Boolean);
  return <span className={calculation ? styles.packSummary : styles.damage} aria-live="polite">
    {calculation && <strong>{text('packs.title')}</strong>}
    {payouts.length > 0 && <span className={styles.gains}>{payouts.map(value => <span key={String(value)}>{value}</span>)}</span>}
    <span className={styles.spend}>{text('packs.damage')} <strong>{formatDollars(total.cents)}</strong>
      {total.predictedPricing && <small className={styles.predicted}>{text('packs.predicted')}</small>}
      {calculation && total.missingPrice && <small>{text('calc.unpriced')}</small>}
    </span>
  </span>;
}

const sections = ['sale', 'upcoming', 'topup', 'month', 'once', 'conditional'] as const;
type Section = typeof sections[number];
function category(pack: PlannedPack): Section {
  if (pack.upcoming || pack.predictedPricing) return 'upcoming';
  if (pack.topup) return 'topup';
  if (!pack.period) return 'sale';
  if (pack.period !== 'once') return 'month';
  return pack.condition ? 'conditional' : 'once';
}

function PackRewards({ pack, useOP, value }: { pack: PlannedPack; useOP: boolean; value: ReturnType<typeof packValue> }) {
  const text = useSiteText(PULLS_TEXT);
  if (pack.topup) return <div className={styles.contents}>
    <span className={useOP ? undefined : 'pulls-report-uncounted'} title={useOP ? undefined : text('resources.opNotCounted')}>
      <RewardAmount resource="op" amount={packOriginite(pack, pack.quantity || 1)} />
    </span>
    {pack.includeBonus && <small>{text('packs.each', { first: pack.originitePrime + pack.topup.first, amount: pack.originitePrime + pack.topup.repeat })}</small>}
  </div>;
  if (value.signInOP || value.signInOrundum) return <div className={styles.contents}>
    <small>{text('packs.signIns')}</small>
    {value.signInOP > 0 && <span className={useOP ? undefined : 'pulls-report-uncounted'} title={useOP ? undefined : text('resources.opNotCounted')}>
      <RewardAmount resource="op" amount={value.signInOP} iconOnly />
    </span>}
    {value.signInOrundum > 0 && <RewardAmount resource="orundum" amount={value.signInOrundum} iconOnly />}
  </div>;
  const walletOnly = !pack.permits && !pack.orundum && !pack.originitePrime && !pack.cardDays;
  const items = pack.contents ?? [];
  const preview = items.find(item => item.hasIcon) ?? items[0];
  const previewIcon = preview?.hasIcon ? getMaterialIconPath(preview.name) : null;
  const permit = items.find(item => item.hasIcon && item.name.endsWith('Headhunting Permit'));
  const permitIcon = permit && getMaterialIconPath(permit.name);
  const names: Record<string, string> = {
    'Top Operator Training Invitation Letter': text('packs.trainingLetter'),
    'Special Ten-roll Headhunting Permit': text('packs.specialPermit'),
    'Ten-roll Kernel Headhunting Permit': text('packs.kernelPermit'),
    'Module Data Block': text('packs.block'),
    'Strategic Battle Record': text('packs.battleRecord'),
    'Automatic Chip Pack Etcher': text('packs.etcher'),
  };
  return <div className={styles.contents}>
    {walletOnly && (preview ? <span className={styles.item} title={preview.name}>
      {previewIcon && <Image src={previewIcon} width={24} height={24} alt="" />}
      <span>{formatNumber(preview.count)} <small>{names[preview.name] ?? preview.name}</small></span>
    </span> : <small>{text('packs.noPulls')}</small>)}
    {pack.cardDays && <small>{text('packs.card', { days: pack.cardDays * (pack.quantity || 1) })}</small>}
    {pack.permits > 0 && <RewardAmount resource="pulls" amount={pack.permits} icon={permitIcon ?? undefined} />}
    {pack.tenRolls > 0 && <small>{text('packs.tenRolls', { count: pack.tenRolls })}</small>}
    {pack.originitePrime > 0 && <span className={useOP ? undefined : 'pulls-report-uncounted'} title={useOP ? undefined : text('resources.opNotCounted')}>
      <RewardAmount resource="op" amount={pack.cardDays ? packOriginite(pack, pack.quantity || 1) : pack.originitePrime} iconOnly />
    </span>}
    {pack.orundum > 0 && <RewardAmount resource="orundum" amount={pack.orundum} iconOnly />}
  </div>;
}

function groupOffers(packs: PlannedPack[]) {
  const groups = new Map<string, PlannedPack[]>();
  for (const pack of packs) {
    const key = category(pack) === 'upcoming'
      ? JSON.stringify([pack.start, pack.end, pack.projectedEvent, !!pack.predictedPricing])
      : String(!pack.period || pack.period === 'month' || pack.period === 'week' ? pack.end : 0);
    const group = groups.get(key) ?? [];
    group.push(pack);
    groups.set(key, group);
  }
  return [...groups].sort((a, b) => a[1][0].start - b[1][0].start);
}

export default function PaidPacks({ packs, total, needsImport, useOP, onChange }: Summary & {
  packs: PlannedPack[];
  needsImport: boolean;
  onChange: (id: string, patch: Partial<PackChoices[string]>) => void;
}) {
  const text = useSiteText(PULLS_TEXT);
  const locale = useSiteLocale();
  const [previewId, setPreviewId] = useState('');
  const preview = packs.find(pack => pack.id === previewId);
  const [selected, setSelected] = useState<Section>('sale');
  const available = sections.filter(key => packs.some(pack => category(pack) === key));
  const section = available.includes(selected) ? selected : available[0];
  const visible = packs.filter(pack => category(pack) === section);
  const [event, setEvent] = useState('');
  const future = section === 'upcoming';
  const groups = groupOffers(visible);
  const eventKey = groups.find(([key]) => key === event)?.[0] ?? groups[0]?.[0];
  const calendarDay = (ms: number) => serverCalendarTime(new Date(ms), 'en').toISOString().slice(0, 10);
  // Some events open several offers on the same day with different deadlines.
  const windowLabel = (pack: PlannedPack) => {
    const start = calendarDay(pack.start), end = calendarDay(pack.end);
    const first = start.slice(0, 4) === end.slice(0, 4) ? formatDayMonth(start, locale) : formatDayMonthYear(start, locale);
    return first + ' – ' + formatDayMonthYear(end, locale);
  };
  const date = (ms: number) => {
    const time = serverCalendarTime(new Date(ms), 'en').toISOString();
    return formatDayMonth(time.slice(0, 10), locale).replaceAll(' ', '\u00a0') + '\u00a0' + time.slice(11, 16);
  };
  const restriction = (pack: PlannedPack) => pack.banner && (pack.name.startsWith(pack.banner)
    ? text('packs.bannerEnds', { date: date(pack.expires) }) : text('packs.only', { banner: pack.banner, date: date(pack.expires) }));
  const tabs = available.length > 1;
  return <details className={styles.packs}>
    <summary>
      <span className={styles.title}><ChevronGlyph />{text('packs.title')}</span>
      <WalletDamage total={total} useOP={useOP} />
    </summary>
    <div className={styles.toolbar}>
      {tabs && <Tabs id="pack-category" label={text('packs.category')} value={section} onChange={setSelected}
        options={available.map(key => {
          const label = text(`packs.${key}`);
          return { value: key, title: label, ariaLabel: key === 'upcoming' ? label : undefined, label: key === 'sale' ? label : <>
            <span className={styles.full}>{label}</span>
            <span className={styles.short}>{text(`packs.${key}Short`)}</span>
          </> };
        })} />}
      <div className={styles.help}>
        <small>{text('packs.serverTime')}</small>
        <InfoPopover label={text('packs.help')}>
          <strong>{text('packs.serverTime')}</strong>
          <p>{text('packs.instructions')}</p>
          <p>{text('packs.rateHelp')}</p>
          <p>{text('packs.refresh')}</p>
        </InfoPopover>
      </div>
    </div>
    <div {...(tabs ? tabPanelProps('pack-category', section) : {})}>
      {needsImport && visible.some(pack => pack.needsImport) && <p className="hint">{text('packs.refresh')}</p>}
      {future && <div className={styles.future}>
        {groups.length > 1 && <StyledSelect label={text('packs.selectEvent')} className={styles.event}
          renderValue={option => <span className={styles.eventLabel}>{option.label}</span>}
          value={eventKey} onChange={setEvent} options={groups.map(([key, group]) => {
            const pack = group[0];
            const label = [windowLabel(pack), pack.projectedEvent?.replace(/^\[[^\]]+\]\s*/, '') || text('packs.event'),
              pack.predictedPricing && text('packs.predicted')].filter(Boolean).join(' · ');
            return { value: key, label };
          })} />}
        {visible.some(pack => pack.predictedPricing) && <small>{text('packs.predictHint')}</small>}
      </div>}
      {section === 'topup' && <p className="hint">{text('packs.topupHelp')}</p>}
      {section === 'conditional' && <p className="hint">{text('packs.eligibility')}</p>}
      {visible.some(pack => pack.cardDays) && <p className="hint">{text(section === 'month' ? 'packs.cardHelp' : 'packs.starterHelp')}</p>}
      <div className={styles.headings} aria-hidden="true">
        <span>{text('packs.columnName')}</span><span>{text('packs.columnRewards')}</span>
        <span>{text('packs.perPull')}</span><span>{text('packs.columnPrice')}</span><span>{text('packs.columnQty')}</span>
      </div>
      {groups.map(([key, group]) => {
        if (future && key !== eventKey) return null;
        const first = group[0];
        const stamp = future ? text(first.predictedPricing ? 'packs.predictedWindow' : 'packs.window', { dates: windowLabel(first) })
          : key === '0' ? null : first.closed ? text('packs.closed') : text(first.period ? 'packs.resets' : 'packs.ends', { date: date(first.end) });
        const common = first.banner && group.every(pack => restriction(pack) === restriction(first)) ? restriction(first) : null;
        return <div key={key}>
          {stamp && <div className={styles.deadline}>
            {future && first.projectedEvent && <strong>{first.projectedEvent}</strong>}
            <strong>{stamp}</strong>
            {first.predictedPricing && <span className={styles.predicted}>{text('packs.predicted')}</span>}
            {common && <span>{common}</span>}
          </div>}
          <ul aria-label={stamp ?? undefined}>{group.map(pack => {
            const quantityLabel = text('packs.quantity', { name: pack.name });
            const limit = pack.closed ? pack.quantity : pack.remaining;
            const soldOut = !pack.remaining;
            const value = packValue(pack, useOP);
            const { rate } = value;
            const note = [
              pack.bought > 0 && text(soldOut ? 'packs.complete' : 'packs.bought', { count: pack.bought, limit: pack.limit, remaining: pack.remaining }),
              pack.activeDays && text('packs.active', { days: pack.activeDays, left: pack.remaining }),
              !common && restriction(pack), pack.condition,
              pack.bonus && text(pack.bonus === 'available' ? 'packs.bonusAvailable' : pack.bonus === 'used' ? 'packs.bonusUsed' : 'packs.bonusUnknown'),
              pack.priceCny && text('packs.cnPrice', { price: formatNumber(pack.priceCny) }),
              !future && !pack.topup && !pack.goodId && !pack.goodIds?.length && text('packs.noId'),
            ].filter(Boolean).join(' · ');
            return <li key={pack.id} className={pack.quantity ? styles.chosen : soldOut ? styles.sold : undefined}>
              <div className={styles.identity}>
                <span><strong>{pack.name}</strong>
                  <button type="button" className="action-popover-trigger info-popover-trigger" aria-haspopup="dialog"
                    aria-label={text('packs.contents', { name: pack.name })} onClick={() => setPreviewId(pack.id)}>
                    <InfoIcon />
                  </button>
                </span>
                {pack.bonus === 'unknown' && pack.topup
                  ? <label className={`check ${styles.assume}`}>
                      <input type="checkbox" checked={!!pack.includeBonus} aria-label={text('packs.useBonusFor', { name: pack.name })}
                        onChange={event => onChange(pack.id, { assumeBonusAt: event.target.checked ? pack.topup!.reset : undefined })} />
                      {text('packs.useBonus')} <small>{text('packs.bonusUnknown')}</small>
                    </label>
                  : note && <small>{note}</small>}
                {pack.predictedPricing && pack.priceEdited && <small>
                  {text('packs.custom')} · <button className="btn-bare" type="button"
                    onClick={() => onChange(pack.id, { priceUsdCents: undefined })}>{text('packs.useEstimate')}</button>
                </small>}
              </div>
              <div className={styles.comparison}>
                <PackRewards pack={pack} useOP={useOP} value={value} />
                <span className={styles.rate}>
                  <span className="visually-hidden">{text('packs.perPull')} </span>
                  {typeof rate === 'number' && <small aria-hidden="true">{text('packs.perPull')}</small>}
                  {typeof rate === 'number' ? <strong>{rate ? formatDollars(rate) : '<' + formatDollars(1)}</strong>
                    : <small>{text(rate === 'unpriced' ? 'packs.needPrice' : `packs.${rate}`)}</small>}
                </span>
              </div>
              {soldOut ? <>
                <span className={styles.fixedPrice}>{pack.priceUsdCents ? formatDollars(pack.priceUsdCents) : '—'}</span>
                <span className={styles.status}>{text(pack.period === 'subscription' ? 'packs.atCap' : 'packs.soldOut')}</span>
              </> : <>
                <label className={styles.price}>$
                  <NumberInput className="number-input" inputMode="decimal" min="0.01" step="0.01" max={MAX_PRICE_CENTS / 100}
                    aria-label={text('packs.price', { name: pack.name })} placeholder="—"
                    value={pack.priceUsdCents ? pack.priceUsdCents / 100 : ''}
                    onFocus={event => event.currentTarget.select()}
                    onChange={event => {
                      if (event.target.validity.valid) onChange(pack.id, { priceUsdCents: Math.round(event.target.valueAsNumber * 100) });
                    }} />
                </label>
                {pack.limit <= 3 ? <SegmentedControl label={quantityLabel} value={pack.quantity}
                  options={Array.from({ length: pack.limit + 1 }, (_, value) => ({ value, label: value, disabled: value > limit }))}
                  onChange={quantity => onChange(pack.id, { quantity })} />
                  : <div className={styles.stepper} role="group" aria-label={quantityLabel}>
                      <button type="button" className="ghost btn-icon" aria-label={text('packs.decrease', { name: pack.name })}
                        disabled={pack.quantity === 0} onClick={() => onChange(pack.id, { quantity: pack.quantity - 1 })}>−</button>
                      <NumberInput aria-label={quantityLabel} className="number-input" value={pack.quantity} min={0} step={1} max={limit}
                        onFocus={event => event.currentTarget.select()}
                        onChange={event => { if (event.target.validity.valid) onChange(pack.id, { quantity: event.target.valueAsNumber }); }} />
                      <button type="button" className="ghost btn-icon" aria-label={text('packs.increase', { name: pack.name })}
                        disabled={pack.quantity >= limit} onClick={() => onChange(pack.id, { quantity: pack.quantity + 1 })}>+</button>
                    </div>}
              </>}
            </li>;
          })}</ul>
        </div>;
      })}
    </div>
    {preview && <PackPreview pack={preview} onClose={() => setPreviewId('')} />}
  </details>;
}
