import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import type { GetServerSideProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import ModeMark from '@/components/stages/ModeMark';
import PageHeader from '@/components/ui/PageHeader';
import { CCB_TEXT } from '@/components/ccb/strings';
import BattleplanLoading from '@/components/ccb/BattleplanLoading';
import type { CcbOverviewSummary } from '@/lib/ccb/types';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { gameModeJsonLd } from '@/lib/seo/structuredData';

interface BattleplanPageProps {
  catalogueUrl: string;
  listed: boolean;
  ccbSummary: CcbOverviewSummary | null;
}

// Keep the interactive calculator out of the Worker and the archive out of Next's HTML props.
const BattleplanLoader = dynamic(() => import('@/components/ccb/BattleplanLoader'), { ssr: false });

export default function BattleplanPage(props: BattleplanPageProps) {
  const t = useSiteText(CCB_TEXT);
  const [loaderActive, setLoaderActive] = useState(false);
  const handleReady = useCallback(() => setLoaderActive(true), []);
  const title = t('title');
  const description = t('description');
  return <>
    <PageMeta
      title={title}
      description={description}
      path="/game-modes/ccb"
      noindex={!props.listed}
      jsonLd={gameModeJsonLd({ name: title, description, path: '/game-modes/ccb' })}
    />
    <PageHeader
      slim
      inlineTrail
      back={{ href: '/game-modes', label: t('backGameModes') }}
      eyebrow={<><ModeMark name="contingency-contract.svg" className="head-mark" />{t('eyebrow')}</>}
      title={title}
    />
    {!loaderActive && <BattleplanLoading ccbSummary={props.ccbSummary} />}
    <BattleplanLoader catalogueUrl={props.catalogueUrl} ccbSummary={props.ccbSummary} onReady={handleReady} />
  </>;
}

export const getServerSideProps: GetServerSideProps<BattleplanPageProps> = async ({ res }) => {
  const [{ readBattleplanRelease }, { readPublicPageVisibility }] = await Promise.all([
    import('@/lib/ccb/release'), import('@/lib/page-visibility/store'),
  ]);
  const [{ manifest, catalogueUrl, release }, visibility] = await Promise.all([
    readBattleplanRelease('ccb'), readPublicPageVisibility(),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  return {
    props: {
      catalogueUrl,
      __contentRelease: release,
      ccbSummary: manifest.ccbSummary ?? null,
      listed: visibility.listed.includes('ccb'),
    },
  };
};
