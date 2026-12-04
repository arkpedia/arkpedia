import type { GetServerSideProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import ModeMark from '@/components/stages/ModeMark';
import PageHeader from '@/components/ui/PageHeader';
import BattleplanLoader from '@/components/ccb/BattleplanLoader';
import { MATRIX_TEXT as T } from '@/components/matrix/strings';
import type { BattleplanManifest, MatrixOverviewSummary } from '@/lib/ccb/types';
import { gameModeJsonLd } from '@/lib/seo/structuredData';

interface MatrixPageProps {
  catalogueUrl: string;
  listed: boolean;
  matrixSummary: MatrixOverviewSummary | null;
}

export default function MatrixPage({ catalogueUrl, listed, matrixSummary }: MatrixPageProps) {
  return <>
    <PageMeta
      title={T.title}
      description={T.description}
      path="/game-modes/hcm"
      noindex={!listed}
      jsonLd={gameModeJsonLd({ name: T.title, description: T.description, path: '/game-modes/hcm' })}
    />
    <PageHeader slim inlineTrail back={{ href: '/game-modes', label: 'Game Modes' }}
      eyebrow={<><ModeMark name="holographic-combat-matrix.svg" className="head-mark" />{T.eyebrow}</>} title={T.title} />
    <BattleplanLoader catalogueUrl={catalogueUrl} mode="matrix" matrixSummary={matrixSummary} />
  </>;
}

export const getServerSideProps: GetServerSideProps<MatrixPageProps> = async ({ res }) => {
  const [{ readCcbManifest }, { readPublicPageVisibility }] = await Promise.all([
    import('@/lib/content/shippedTable'), import('@/lib/page-visibility/store'),
  ]);
  const [manifest, visibility] = await Promise.all([
    readCcbManifest<BattleplanManifest>(),
    readPublicPageVisibility(),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  return {
    props: {
      catalogueUrl: manifest.matrixCatalogueUrl ?? manifest.catalogueUrl,
      matrixSummary: manifest.matrixSummary ?? null,
      listed: visibility.listed.includes('matrix'),
    },
  };
};
