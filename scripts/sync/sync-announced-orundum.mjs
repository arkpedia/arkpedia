import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DAY_MS, serverCalendarTime, serverInstant } from '../../lib/time/servers.mjs';
import { parseMaintenance } from './sync-official-bulletins.mjs';

const noticeHost = 'https://ark-us-static-online.yo-star.com/';
const months = 'January February March April May June July August September October November December'.split(' ');
const dateField = String.raw`(${months.join('|')}) (\d{1,2}), (\d{2}):(\d{2})`;
const range = new RegExp(String.raw`${dateField} [-–] ${dateField} \(UTC-7\)`);

function endOfRange(text, reference) {
  const match = text.match(range);
  if (!match) return null;
  const year = Number(reference.slice(0, 4));
  const month = months.indexOf(match[5]);
  const near = Date.parse(reference);
  const instant = y => serverInstant(y, month + 1, Number(match[6]), Number(match[7]), 'en') + Number(match[8]) * 60000 + 59000;
  const guess = instant(year);
  return guess < near - 30 * DAY_MS ? instant(year + 1) : guess;
}

export function parseOrundumNotice(notice, html) {
  const text = html.replace(/<\/(?:p|div|li)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ');
  const source = notice.url;
  const base = { id: `en-notice-${notice.id}`, title: notice.title, server: 'en', source, endAt: null };
  if (/^questionnaire\b/i.test(notice.title)) {
    const parts = /Duration:\s*([^]*?)Reward:\s*([^]*?)Reward Distribution:\s*([^]*)/i.exec(text);
    if (!parts) return null;
    const distribution = endOfRange(parts[3], notice.date);
    const formCloses = endOfRange(parts[1], notice.date);
    const amount = Number(parts[2].match(/\bOrundum\s*[*×]\s*([\d,]+)/i)?.[1]?.replaceAll(',', ''));
    if (!formCloses || !distribution || distribution <= formCloses || !Number.isSafeInteger(amount) || amount <= 0) return null;
    return { ...base, kind: 'questionnaire', amount, startAt: new Date(distribution).toISOString(),
      eligibility: `Submit the questionnaire by ${serverCalendarTime(new Date(formCloses), 'en').toISOString().slice(0, 10)} (game time). The forecast uses the last announced delivery day.` };
  }
  const window = parseMaintenance(html, 'en', notice.date);
  const compensation = /\bCompensation\s*([^]*?)Requirements to Receive Compensation\s*([^\n]+)/i.exec(text);
  const amount = Number(compensation?.[1].match(/\bOrundum\s*[*×]\s*([\d,]+)/i)?.[1]?.replaceAll(',', ''));
  if (!window || !Number.isSafeInteger(amount) || amount <= 0 || !/created a character before/i.test(compensation?.[2] ?? '')) return null;
  const maintenanceDay = serverCalendarTime(new Date(window.startAt), 'en').toISOString().slice(0, 10);
  return { ...base, kind: 'maintenance', title: `Maintenance compensation · ${maintenanceDay}`, amount, startAt: window.endAt, eligibility: compensation[2].trim() };
}

export async function syncAnnouncedOrundum(root = '.', now = Date.now(), fetcher = fetch) {
  const read = file => JSON.parse(fs.readFileSync(`${root}/data/${file}.json`, 'utf8'));
  const table = read('event-announcements');
  const rows = read('official-bulletins').regions.en.notices;
  const grants = new Map((table.orundumGrants ?? []).filter(grant => Date.parse(grant.endAt ?? grant.startAt) >= now - 30 * DAY_MS).map(grant => [grant.id, grant]));
  for (const notice of rows) {
    if (!(notice.maintenance || /^questionnaire\b/i.test(notice.title)) || !notice.url?.startsWith(noticeHost)
      || !/^\d+$/.test(notice.id) || Date.parse(notice.date) < now - 30 * DAY_MS) continue;
    const response = await fetcher(notice.url, { redirect: 'error', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error(`Official notice ${notice.id} returned HTTP ${response.status}`);
    const grant = parseOrundumNotice(notice, await response.text());
    if (grant) grants.set(grant.id, grant);
  }
  const values = [...grants.values()].sort((a, b) => a.id.localeCompare(b.id));
  if (JSON.stringify(values) !== JSON.stringify(table.orundumGrants ?? [])) {
    fs.writeFileSync(`${root}/data/event-announcements.json`, JSON.stringify({ ...table, orundumGrants: values }, null, 2) + '\n');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await syncAnnouncedOrundum();
