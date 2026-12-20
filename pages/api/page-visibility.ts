import { withApiMetrics } from '@/lib/server/apiMetrics';
import { readPublicPageVisibility } from '@/lib/page-visibility/store';

export default withApiMetrics('page-visibility', async (req, res, metric) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  return res.json(await readPublicPageVisibility(metric));
});
