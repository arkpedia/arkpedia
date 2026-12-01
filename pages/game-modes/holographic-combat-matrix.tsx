import type { GetServerSideProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import MatrixWorkspace from '@/components/matrix/MatrixWorkspace';
import { MATRIX_TEXT as T } from '@/components/matrix/strings';
import type { MatrixArchive } from '@/lib/ccb/matrix';

interface MatrixPageProps extends MatrixArchive { listed: boolean }

export default function MatrixPage({ listed, ...archive }: MatrixPageProps) {
  return <>
    <PageMeta title={T.title} description={T.description} path="/game-modes/holographic-combat-matrix" noindex={!listed} />
    <PageHeader slim inlineTrail back={{ href: '/game-modes', label: 'Game Modes' }} eyebrow={T.eyebrow} title={T.title} />
    <MatrixWorkspace {...archive} />
  </>;
}

export const getServerSideProps: GetServerSideProps<MatrixPageProps> = async ({ res }) => {
  const [{ default: archive }, { readPublicPageVisibility }] = await Promise.all([
    import('@/config/ccb-matrix.json'), import('@/lib/page-visibility/store'),
  ]);
  const visibility = await readPublicPageVisibility();
  res.setHeader('Cache-Control', 'no-store');
  const { source, note, batches } = archive as unknown as MatrixArchive;
  // Newest batch first, as the game opens on it.
  return { props: { source, note, batches: [...batches].sort((a, b) => b.number - a.number), listed: visibility.listed.includes('matrix') } };
};
