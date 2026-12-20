import { withApiMetrics } from '@/lib/server/apiMetrics';
import { dashboardEnv } from '@/lib/dashboard/access';
import { readerCampaigns } from '@/lib/dashboard/campaignCatalog';
import { publicRead, cacheablePublicFeed } from '@/lib/edition/liveApi';
import { EDITION_URL } from '@/lib/edition/editions';
import { campaignEdition, type SponsorArtwork } from '@/lib/sponsors/campaigns';
import { rotationSlots } from '@/lib/sponsors/rotation';

/** One site's campaigns: Arkpedia's, or with ?edition=endfield the Endfield site's, which reads
 *  them from its own origin and so needs whole addresses for artwork uploaded here. */
export default withApiMetrics('sponsor-campaigns', async (req, res, metric) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie, Authorization, CF-Access-JWT-Assertion');
  if (!publicRead(req, res)) return;
  const reusable = cacheablePublicFeed(req, dashboardEnv().ARKPEDIA_DEPLOYMENT_ROLE);
  const edition = req.query.edition === 'endfield' ? 'endfield' : 'arknights';
  const art = <T extends SponsorArtwork>(value: T): T => edition === 'endfield' && value.image.startsWith('/')
    ? { ...value, image: new URL(value.image, EDITION_URL.arknights).href } : value;
  try {
    const table = await readerCampaigns(reusable, metric);
    const campaigns = table.campaigns.filter(campaign => campaignEdition(campaign) === edition);
    const ids = new Set(campaigns.map(campaign => campaign.id));
    const rotations = Object.fromEntries(rotationSlots.flatMap(slot => table.rotations?.[slot]
      ? [[slot, table.rotations[slot].filter(turn => ids.has(turn.id))]] : []));
    if (reusable) res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30');
    res.json({ ...table, rotations, campaigns: campaigns.map(campaign => ({
      ...art(campaign), ...(campaign.mainArtwork && { mainArtwork: art(campaign.mainArtwork) }),
      ...(campaign.mobileArtwork && { mobileArtwork: art(campaign.mobileArtwork) }) })) });
  } catch (error) { metric.failed(error); res.setHeader('Cache-Control', 'no-store'); res.status(503).end(); }
});
