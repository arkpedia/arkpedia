import fs from 'node:fs';
import { RECORD_EDITORIAL_FILE, storyMapLabelId, offlineEditorialId, packEditorialId, recordEditorialMessage, sponsorEditorialMessages, webEditorialId } from '../../lib/i18n/recordEditorialText';
import type { SiteMessage } from '../../lib/i18n/catalogues';
import type { CommunityEvent } from '../../lib/schedule/eventTypes';
import type { WorldWebEvent } from '../../lib/community/worldDirectory';
import { messagePlaceholders } from '../../lib/i18n/siteText';
import { EXTRA_SELECTOR_COPY } from '../../lib/selectors/editorial';
import { checkSponsorCampaigns, unifiedLootBarCampaigns } from '../../lib/sponsors/campaigns';
import { buildTechniqueGroups } from '../../lib/techniques/buildTechniqueGroups';
import { UMBRELLA_DESCRIPTIONS } from '../../lib/techniques/autoTechniques';

interface Project { id: string; category: string; description: string; action: string }
interface Stage { slug: string; reason: string }
interface TicketCopy { description: string; note?: string }
type Tickets = Record<string, TicketCopy>;
interface EventRow {
  tickets?: Tickets;
  groups?: { source: string; tickets?: Tickets; packs?: { name: string; notes?: string[] }[] }[];
}

function read<T>(name: string, fallback: T): T {
  const file = `data/${name}.json`;
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as T : fallback;
}

const messages: SiteMessage[] = [];
const collect = (...rows: SiteMessage[]) => messages.push(...rows);

for (const { id, category, description, action } of read<{ projects: Project[] }>('community-projects', { projects: [] }).projects) {
  collect(...recordEditorialMessage('record-projects', id, 'category', category),
    ...recordEditorialMessage('record-projects', id, 'description', description),
    ...recordEditorialMessage('record-projects', id, 'action', action));
}
for (const event of read<{ events: CommunityEvent[] }>('community-offline-events', { events: [] }).events) {
  collect(...recordEditorialMessage('record-community-events', offlineEditorialId(event), 'title', event.name));
}
for (const { url, name } of read<WorldWebEvent[]>('community-web-events', [])) {
  collect(...recordEditorialMessage('record-community-events', webEditorialId(url), 'title', name));
}
for (const { slug, reason } of read<{ stages: Stage[] }>('stage-guesser', { stages: [] }).stages) {
  collect(...recordEditorialMessage('record-stage-guesser', slug, 'reason', reason));
}
function selectorMessages(tickets?: Tickets) {
  for (const [id, { description, note }] of Object.entries(tickets ?? {})) {
    collect(...recordEditorialMessage('record-selectors', id, 'description', description),
      ...recordEditorialMessage('record-selectors', id, 'note', note));
  }
}
selectorMessages(EXTRA_SELECTOR_COPY);
const announcements = Object.values(read<{ events: Record<string, EventRow> }>('event-announcements', { events: {} }).events);
const officialRewards = Object.values(read<{ events: Record<string, EventRow> }>('event-rewards', { events: {} }).events);
for (const { groups, tickets } of [...announcements, ...officialRewards]) {
  selectorMessages(tickets);
  for (const group of groups ?? []) selectorMessages(group.tickets);
}
for (const group of announcements.flatMap(event => event.groups ?? [])) {
  for (const pack of group.packs ?? []) {
    const id = packEditorialId(pack.name, group.source);
    for (const note of pack.notes ?? []) collect(...recordEditorialMessage('record-pack-notes', id, 'note', note));
  }
}
for (const { levels } of read<{ levels: { defenseNote?: string }[] }[]>('dps-enemy-presets', [])) {
  for (const { defenseNote } of levels) collect(...recordEditorialMessage('record-dps', 'defenses', 'note', defenseNote));
}
const sponsors = unifiedLootBarCampaigns(checkSponsorCampaigns(read('sponsor-campaigns', { version: 1, campaigns: [] })));
collect(...sponsorEditorialMessages(sponsors.campaigns));
for (const { name, definition } of buildTechniqueGroups()) {
  collect(...recordEditorialMessage('record-techniques', name, 'name', name),
    ...recordEditorialMessage('record-techniques', name, 'definition', definition));
}
for (const [name, note] of Object.entries(UMBRELLA_DESCRIPTIONS)) collect(...recordEditorialMessage('record-techniques', name, 'umbrella', note));
interface StoryMap { elements?: { type: string; text?: string }[]; manga?: { id: string; title?: string; description?: string }[] }
const storyMap = read<StoryMap>('story-map', {});
// A map label has no id of its own: its words are its identity (storyMapLabelId).
for (const { type, text } of storyMap.elements ?? []) {
  if (type === 'text' && text?.trim()) collect(...recordEditorialMessage('record-story-map', storyMapLabelId(text), 'text', text));
}
for (const { id, title, description } of storyMap.manga ?? []) {
  collect(...recordEditorialMessage('record-manga', id, 'title', title), ...recordEditorialMessage('record-manga', id, 'description', description));
}
for (const { id, name } of read<{ 'supporter-tier'?: { id: string | number; name: string }[] }>('patreon-supporters', {})['supporter-tier'] ?? []) {
  collect(...recordEditorialMessage('record-support', String(id), 'name', name));
}

const unique = new Map<string, SiteMessage>();
for (const row of messages) {
  if (messagePlaceholders(row.english).length) throw new Error(`${row.key}: editorial record text cannot contain placeholders`);
  const before = unique.get(row.key);
  if (before && before.english !== row.english) throw new Error(`${row.key}: editorial text key collision`);
  unique.set(row.key, row);
}
const ordered = [...unique.values()].sort((left, right) => left.key.localeCompare(right.key, 'en'));
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync(`public/${RECORD_EDITORIAL_FILE}`, JSON.stringify(ordered) + '\n');
console.log(`Wrote ${ordered.length} source messages to public/${RECORD_EDITORIAL_FILE}`);
