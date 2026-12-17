import type { NextApiRequest, NextApiResponse } from 'next';
import { readerCampaigns } from '@/lib/dashboard/campaignCatalog';
import { publicRead } from '@/lib/edition/liveApi';
import { EDITION_URL } from '@/lib/edition/editions';
import { campaignEdition, type SponsorArtwork } from '@/lib/sponsors/campaigns';

/** One site's campaigns: Arkpedia's, or with ?edition=endfield the Endfield site's, which reads
 *  them from its own origin and so needs whole addresses for artwork uploaded here. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!publicRead(req, res)) return;
  const edition = req.query.edition === 'endfield' ? 'endfield' : 'arknights';
  const art = <T extends SponsorArtwork>(value: T): T => edition === 'endfield' && value.image.startsWith('/')
    ? { ...value, image: new URL(value.image, EDITION_URL.arknights).href } : value;
  try {
    const table = await readerCampaigns();
    res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30');
    res.json({ ...table, campaigns: table.campaigns.filter(campaign => campaignEdition(campaign) === edition).map(campaign => ({
      ...art(campaign), ...(campaign.mainArtwork && { mainArtwork: art(campaign.mainArtwork) }),
      ...(campaign.mobileArtwork && { mobileArtwork: art(campaign.mobileArtwork) }) })) });
  } catch { res.setHeader('Cache-Control', 'no-store'); res.status(503).end(); }
}
