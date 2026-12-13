import type { SponsorCampaign } from '@/lib/sponsors/campaigns';

export function campaignLabel(c: Pick<SponsorCampaign, 'id' | 'sponsor'>) {
  return c.id.split('-').map(word => word.toLowerCase() === c.sponsor.toLowerCase() ? c.sponsor : word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}
