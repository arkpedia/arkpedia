import Link from 'next/link';
import Image from '@/components/content/ContentImage';
import ItemName from '@/components/content/ItemName';
import { useTimingQualifier } from '@/components/ui/useTimingQualifier';
import { assetFileName } from '@/lib/assets/assetUrl';
import { eventTitle } from '@/lib/events/eventName.mjs';
import { serverEventPresentation } from '@/lib/events/serverPresentation';
import type { FarmingTier } from '@/lib/farming/farmingTypes';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { countdownSpan, upcomingFarmingEvents, type FarmingEvent, type FarmingWindows } from '@/lib/schedule/countdownWindows';
import { matchesSearch, normalizeForSearch } from '@/lib/search/searchNormalize';
import { serverDay, SERVER_TIME } from '@/lib/time/servers.mjs';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { FARMING_TEXT } from './strings';

function MaterialIcon({ material }: { material: string }) {
  return <Image src={`/material-icons/${assetFileName(material)}.webp`} alt="" width={36} height={36} />;
}

function StageCode({ code }: { code: string }) {
  return <span className="farming-stage-chip farming-kind-eventActive">{code}</span>;
}

/** The event's own stages, including stages with several repeatable drops. */
export function EventStageDrops({ stages }: Pick<FarmingEvent, 'stages'>) {
  const drops = new Map<string, string[]>();
  for (const { stageCode, material } of stages) {
    const materials = drops.get(stageCode) ?? [];
    materials.push(material);
    drops.set(stageCode, materials);
  }
  // Several low-level stages offer the same six materials. List their codes
  // together rather than repeating every icon and link for each stage.
  const groups = new Map<string, { codes: string[]; materials: string[] }>();
  for (const [code, materials] of drops) {
    const key = JSON.stringify([...materials].sort());
    const group = groups.get(key) ?? { codes: [], materials };
    group.codes.push(code);
    groups.set(key, group);
  }
  return <dl className="event-farm-stages">
    {/* Later stages carry the higher-tier materials. */}
    {[...groups.values()].reverse().map(({ codes, materials }) => (
      <div key={codes[0]}>
        <dt className="farming-codes">{codes.map(code => <StageCode key={code} code={code} />)}</dt>
        <dd className="reading-copy">
          {materials.map(material => (
            <Link key={material} prefetch={false} href={{ pathname: '/farming', query: { view: 'events', q: material } }}>
              <MaterialIcon material={material} /><ItemName name={material} />
            </Link>
          ))}
        </dd>
      </div>
    ))}
  </dl>;
}

export function FarmingDates({ row }: { row: FarmingEvent }) {
  const { server } = useRegionalTime();
  const qualifier = useTimingQualifier()(row.releaseTiming);
  const offset = SERVER_TIME[row.estimated ? 'en' : server].offset;
  const start = serverDay(row.start / 1000, offset);
  const end = serverDay((row.end - 1) / 1000, offset);
  return <span className="farming-dates">{start}–{end}{qualifier && <span>{qualifier}</span>}</span>;
}

interface Props {
  windows?: FarmingWindows;
  tiers: FarmingTier[];
  now: number;
  query: string;
}

/** Group by material first so that two opportunities can be compared side by side.
 * One line per event, even when several of its stages drop the same material. */
export function EventFarmingList({ windows, tiers, now, query }: Props) {
  const t = useSiteText(FARMING_TEXT);
  const names = useOfficialRecordNames();
  const official = useOfficialMaterial();
  const { server, schedule } = useRegionalTime();
  const events = windows ? upcomingFarmingEvents(windows, now) : [];
  const byMaterial = new Map<string, { row: FarmingEvent; title: string; lang?: string; codes: string[] }[]>();
  for (const row of events) {
    const own = serverEventPresentation(schedule?.events?.[row.event], server);
    const translated = official.event(row.event)?.name;
    const title = own.name ?? translated ?? eventTitle(row.event);
    const lang = own.name ? own.lang : translated ? official.lang : 'en';
    const found = new Map<string, string[]>();
    for (const { material, stageCode } of row.stages) {
      if (!matchesSearch([material, names.item(material), row.event, title, stageCode].join(' '), query)) continue;
      const codes = found.get(material) ?? [];
      codes.push(stageCode);
      found.set(material, codes);
    }
    for (const [material, codes] of found) {
      const rows = byMaterial.get(material) ?? [];
      rows.push({ row, title, lang, codes });
      byMaterial.set(material, rows);
    }
  }
  if (!byMaterial.size) return <p role="status" className="notice">{t(events.length ? 'noMatches' : 'noStages')}</p>;

  function opportunities(material: string) {
    const rows = byMaterial.get(material);
    if (!rows) return null;
    return <div className="farming-opportunities" key={material}>
      <dt><MaterialIcon material={material} /><ItemName name={material} /></dt>
      {rows.map(({ row, title, lang, codes }) => {
        const active = now >= row.start;
        const span = countdownSpan(active ? row.end : row.start, now);
        return <dd key={row.event + row.start}>
          <span className="farming-codes">{codes.map(code => <StageCode key={code} code={code} />)}</span>
          <span className="reading-copy"><Link lang={lang} prefetch={false} href={`/events/${encodeURIComponent(row.event)}#stages`}>{title}</Link></span>
          <span className={active ? 'farming-countdown farming-countdown-now' : 'farming-countdown'}>
            {t(`countdown.${active ? 'left' : 'in'}.${span.unit}`, { count: span.count })}
          </span>
          <FarmingDates row={row} />
        </dd>;
      })}
    </div>;
  }

  // Retain the guide's tier ordering. A newly released material may predate its guide entry.
  const known = new Set(tiers.flatMap(tier => tier.materials.map(m => m.name)));
  const extra = [...byMaterial.keys()].filter(material => !known.has(material));
  // "Device" links should land on Device, ahead of Integrated Device. Keep
  // partial matches underneath for readers who are still typing.
  const needle = normalizeForSearch(query.trim());
  const exact = needle && [...byMaterial.keys()].find(name =>
    normalizeForSearch(name) === needle || normalizeForSearch(names.itemName(name)) === needle);
  const ordered = exact ? [...tiers].sort((a, b) =>
    Number(b.materials.some(m => m.name === exact)) - Number(a.materials.some(m => m.name === exact))) : tiers;
  return <>
    {extra.length > 0 && <dl className="farming-drop-list">{extra.map(opportunities)}</dl>}
    {ordered.map(({ tier, materials }) => materials.some(m => byMaterial.has(m.name)) && (
      <section className="op-section" key={tier}>
        <h2 className="section-title">{t('tier', { n: tier })}</h2>
        <dl className="farming-drop-list">{materials.map(m => opportunities(m.name))}</dl>
      </section>
    ))}
  </>;
}
