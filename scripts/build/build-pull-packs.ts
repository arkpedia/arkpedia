import fs from 'node:fs';
import { readShippedTable } from '../../lib/content/shippedTable';
import type { EventRewardsFile } from '../../lib/events/tableRewards';
import { compilePaidPacks } from '../../lib/pulls/paidPacksServer';
import { getAllEvents } from '../../lib/schedule/schedule';
import { getPullSchedule } from '../../lib/pulls/schedule';

// The first release serving /api/pull-packs can still read /pulls compiled
// before the catalogue existed. Match the planner's fallback, including future
// openings. Filter by expiry at request time, never by the builder's clock.
async function build() {
  const file = await readShippedTable<EventRewardsFile>('event-rewards.json');
  const packs = compilePaidPacks(file, getPullSchedule(), getAllEvents());
  fs.mkdirSync('public/_tables', { recursive: true });
  fs.writeFileSync('public/_tables/pull-packs.json', JSON.stringify(packs));
  console.log(`Shipped ${packs.length} Global pull pack offers.`);
}

void build();
