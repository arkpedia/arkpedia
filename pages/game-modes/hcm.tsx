import dynamic from 'next/dynamic';
import type { GetServerSideProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import ModeMark from '@/components/stages/ModeMark';
import PageHeader from '@/components/ui/PageHeader';
import BattleplanLoading from '@/components/ccb/BattleplanLoading';
import { MATRIX_TEXT as T } from '@/components/matrix/strings';

interface MatrixPageProps { catalogueUrl: string; listed: boolean }

// The same workspace and catalogue as the Contingency Contract page, in its Matrix mode. Browser only, like that page.
const BattleplanLoader = dynamic(() => import('@/components/ccb/BattleplanLoader'), { ssr: false, loading: () => <BattleplanLoading mode="matrix" /> });

export default function MatrixPage({ catalogueUrl, listed }: MatrixPageProps) {
  return <>
    <PageMeta title={T.title} description={T.description} path="/game-modes/hcm" noindex={!listed} />
    <PageHeader slim inlineTrail back={{ href: '/game-modes', label: 'Game Modes' }}
      eyebrow={<><ModeMark name="holographic-combat-matrix.svg" className="head-mark" />{T.eyebrow}</>} title={T.title} />
    <BattleplanLoader catalogueUrl={catalogueUrl} mode="matrix" />
  </>;
}

export const getServerSideProps: GetServerSideProps<MatrixPageProps> = async ({ res }) => {
  const [{ readCcbManifest }, { readPublicPageVisibility }] = await Promise.all([
    import('@/lib/content/shippedTable'), import('@/lib/page-visibility/store'),
  ]);
  const [manifest, visibility] = await Promise.all([
    readCcbManifest<{ catalogueUrl: string; matrixCatalogueUrl?: string }>(),
    readPublicPageVisibility(),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  return { props: { catalogueUrl: manifest.matrixCatalogueUrl ?? manifest.catalogueUrl, listed: visibility.listed.includes('matrix') } };
};
