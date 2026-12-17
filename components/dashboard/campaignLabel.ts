import type { Edition } from '@/lib/edition/editions';
import type { SponsorCampaign } from '@/lib/sponsors/campaigns';

/** The two sites an ad can be for, as both of the dashboard's ad tabs switch between them. */
export const SITE_LABEL = 'Site';
export const SITE_OPTIONS: { value: Edition; label: string }[] = [{ value: 'arknights', label: 'Arkpedia' }, { value: 'endfield', label: 'Endfield' }];

export function campaignLabel(c: Pick<SponsorCampaign, 'id' | 'sponsor'>) {
  return c.id.split('-').map(word => word.toLowerCase() === c.sponsor.toLowerCase() ? c.sponsor : word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}
