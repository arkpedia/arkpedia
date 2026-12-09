import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import type { GetServerSideProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import ModeMark from '@/components/stages/ModeMark';
import PageHeader from '@/components/ui/PageHeader';
import BattleplanLoading from '@/components/ccb/BattleplanLoading';
import { MATRIX_TEXT } from '@/components/matrix/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { BattleplanManifest, MatrixOverviewSummary } from '@/lib/ccb/types';
import { gameModeJsonLd } from '@/lib/seo/structuredData';
import { GAME_MODES_TEXT } from '@/components/game-modes/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

interface MatrixPageProps {
  catalogueUrl: string;
  listed: boolean;
  matrixSummary: MatrixOverviewSummary | null;
}

// The same workspace and catalogue as the Contingency Contract page, in its Matrix mode. Browser only, like that page.
const BattleplanLoader = dynamic(() => import('@/components/ccb/BattleplanLoader'), { ssr: false });

export default function MatrixPage({ catalogueUrl, listed, matrixSummary }: MatrixPageProps) {
  const t = useSiteText(MATRIX_TEXT);
  const [loaderActive, setLoaderActive] = useState(false);
  const t = useSiteText(GAME_MODES_TEXT);
  const handleReady = useCallback(() => setLoaderActive(true), []);
  return <>
    <PageMeta
      title={t('title')}
      description={t('description')}
      path="/game-modes/hcm"
      noindex={!listed}
      jsonLd={gameModeJsonLd({ name: t('title'), description: t('description'), path: '/game-modes/hcm' })}
    />
    <PageHeader slim inlineTrail back={{ href: '/game-modes', label: 'Game Modes' }}
      eyebrow={<><ModeMark name="holographic-combat-matrix.svg" className="head-mark" />{t('eyebrow')}</>} title={t('title')} />
    <PageHeader slim inlineTrail back={{ href: '/game-modes', label: t('index.back') }}
      eyebrow={<><ModeMark name="holographic-combat-matrix.svg" className="head-mark" />{T.eyebrow}</>} title={T.title} />
    {!loaderActive && <BattleplanLoading mode="matrix" matrixSummary={matrixSummary} />}
    <BattleplanLoader catalogueUrl={catalogueUrl} mode="matrix" matrixSummary={matrixSummary} onReady={handleReady} />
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
