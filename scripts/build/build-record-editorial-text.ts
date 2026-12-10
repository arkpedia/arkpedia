import fs from 'node:fs';
import { RECORD_EDITORIAL_FILE, recordEditorialMessage, sponsorEditorialMessages } from '../../lib/i18n/recordEditorialText';
import type { SiteMessage } from '../../lib/i18n/catalogues';
import { messagePlaceholders } from '../../lib/i18n/siteText';
import { EXTRA_SELECTOR_COPY } from '../../lib/selectors/editorial';
import { checkSponsorCampaigns, unifiedLootBarCampaigns } from '../../lib/sponsors/campaigns';

interface Project { id: string; category: string; description: string; action: string }
interface Stage { slug: string; reason: string }
interface TicketCopy { description: string; note?: string }
type Tickets = Record<string, TicketCopy>;
interface EventRow { tickets?: Tickets; groups?: { tickets?: Tickets }[] }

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
for (const source of ['event-announcements', 'event-rewards']) {
  for (const { groups, tickets } of Object.values(read<{ events: Record<string, EventRow> }>(source, { events: {} }).events)) {
    selectorMessages(tickets);
    for (const group of groups ?? []) selectorMessages(group.tickets);
  }
}
for (const { levels } of read<{ levels: { defenseNote?: string }[] }[]>('dps-enemy-presets', [])) {
  for (const { defenseNote } of levels) collect(...recordEditorialMessage('record-dps', 'defenses', 'note', defenseNote));
}
const sponsors = unifiedLootBarCampaigns(checkSponsorCampaigns(read('sponsor-campaigns', { version: 1, campaigns: [] })));
collect(...sponsorEditorialMessages(sponsors.campaigns));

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
