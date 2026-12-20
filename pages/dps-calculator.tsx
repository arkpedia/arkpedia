import dynamic from 'next/dynamic';
import { withContentPage, withPageRows } from '@/lib/content/server';
import PageHeader from '@/components/ui/PageHeader';
import BetaLabel from '@/components/ui/BetaLabel';
import PageMeta from '@/components/layout/PageMeta';
import { toolJsonLd } from '@/lib/seo/structuredData';
import type { Profile } from '@/lib/dps/calculator';
import { withEnemyMotion } from '@/lib/dps/enemyMotion';
import type { EnemyPreset } from '@/lib/dps/enemyTargets';
import type { CalculatorProps } from '@/components/dps/CalculatorWorkspace';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { DPS_TEXT } from '@/components/dps/strings';

type PageProps = CalculatorProps & { listed?: boolean };

function CalculatorLoading({ error, retry }: { error?: Error | null; retry?: () => void }) {
  const t = useSiteText(DPS_TEXT);
  return <main><p role="status">{error
    ? <button type="button" className="ghost btn-sm" onClick={retry}>{t('page.retry')}</button>
    : t('page.loading')}</p></main>;
}

// Only the browser evaluates builds. Keep the rules and equipment tables out of the Worker.
const CalculatorWorkspace = dynamic(() => import('@/components/dps/CalculatorWorkspace'), {
  ssr: false, loading: CalculatorLoading,
});

export default function DpsCalculator({ listed, ...props }: PageProps) {
  const t = useSiteText(DPS_TEXT);
  return (
    <>
      <PageMeta title={t('page.title')} path="/dps-calculator" noindex={!listed}
        description={t('page.description')}
        jsonLd={toolJsonLd({
          name: t('page.title'),
          description: t('page.description'),
          path: '/dps-calculator',
        })} />
      <PageHeader title={<>{t('page.title')} <BetaLabel /></>} eyebrow={t('page.eyebrow')} slim />
      <CalculatorWorkspace {...props} />
    </>
  );
}

async function reviewedCalculatorData() {
  const { default: archive } = await import('@/config/dps-profiles.json');
  return { profiles: archive.operators as unknown as Profile[], dataSource: archive.source };
}

async function currentPresets() {
  return process.env.ARKPEDIA_EXPORT_CONTENT === '1'
    ? (await import('@/lib/dps/enemyTargets')).enemyTargets()
    // The Worker's build reads it from its static files (lib/content/shippedTable.ts): compiled
    // in, it was 0.45 MB of handler.mjs on 2026-12-15. The import stays in the other branch.
    : process.env.ARKPEDIA_WORKER === '1'
      ? await (await import('@/lib/content/shippedTable')).readShippedTable<EnemyPreset[]>('dps-enemy-presets.json')
      : (await import('@/data/dps-enemy-presets.json')).default as EnemyPreset[];
}

export const getStaticProps = withPageRows(withContentPage<PageProps>('/dps-calculator', async () => {
  return {
    props: {
      enemies: await currentPresets(),
      ...await reviewedCalculatorData(),
    },
  };
}, {
  bundledWhenUnpublished: true,
  finalize: async props => {
    const { readPublicPageVisibility } = await import('@/lib/page-visibility/store');
    const visibility = await readPublicPageVisibility();
    // Reviewed profiles belong to the deployed calculator, as in Trends.
    // The live content release can still carry a snapshot from the previous build.
    const enemies = await withEnemyMotion(props.enemies ?? [], currentPresets);
    return { ...props, enemies, ...await reviewedCalculatorData(), listed: visibility.listed.includes('dps') };
  },
}), ['enemies', 'profiles']);
