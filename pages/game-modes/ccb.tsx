import type { GetServerSideProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import ModeMark from '@/components/stages/ModeMark';
import PageHeader from '@/components/ui/PageHeader';
import { CCB_TEXT as T } from '@/components/ccb/strings';
import BattleplanLoader from '@/components/ccb/BattleplanLoader';
import type { BattleplanManifest, CcbOverviewSummary } from '@/lib/ccb/types';
import { gameModeJsonLd } from '@/lib/seo/structuredData';

interface BattleplanPageProps {
  catalogueUrl: string;
  listed: boolean;
  ccbSummary: CcbOverviewSummary | null;
}

const DESCRIPTION = 'Select Contingency Contract Battleplan maps and contracts, then compare original and modified operator and enemy stats.';

export default function BattleplanPage(props: BattleplanPageProps) {
  return <>
    <PageMeta
      title={T.title}
      description={DESCRIPTION}
      path="/game-modes/ccb"
      noindex={!props.listed}
      jsonLd={gameModeJsonLd({ name: T.title, description: DESCRIPTION, path: '/game-modes/ccb' })}
    />
    <PageHeader
      slim
      inlineTrail
      back={{ href: '/game-modes', label: 'Game Modes' }}
      eyebrow={<><ModeMark name="contingency-contract.svg" className="head-mark" />{T.eyebrow}</>}
      title={T.title}
    />
    <BattleplanLoader catalogueUrl={props.catalogueUrl} ccbSummary={props.ccbSummary} />
  </>;
}

export const getServerSideProps: GetServerSideProps<BattleplanPageProps> = async ({ res }) => {
  const [{ readCcbManifest }, { readPublicPageVisibility }] = await Promise.all([
    import('@/lib/content/shippedTable'), import('@/lib/page-visibility/store'),
  ]);
  const [manifest, visibility] = await Promise.all([
    readCcbManifest<BattleplanManifest>(), readPublicPageVisibility(),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  return {
    props: {
      catalogueUrl: manifest.catalogueUrl,
      ccbSummary: manifest.ccbSummary ?? null,
      listed: visibility.listed.includes('ccb'),
    },
  };
};
