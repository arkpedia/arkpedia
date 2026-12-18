import type { ReactNode } from 'react';
import { ContentArt } from '@/components/content/ContentImage';
import { CHROME_TEXT } from '@/components/layout/strings';
import { COMMON_TEXT } from '@/components/ui/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { getFactionIconPath } from '@/lib/operators/classBranchIcons';
import EditionSwitch from './EditionSwitch';
import endministrator from './art/endministrator-peek.webp';

/** Arkpedia's brand with the Arknights subtitle: Endministrator peeks out, a link to the Endfield site.
 *  The art is Gryphline's "ME?" sticker, cut out and mirrored to lean round the wordmark. */
export default function ArkpediaEditionSwitch({ place, children }: { place?: 'bar' | 'drawer'; children: ReactNode }) {
  const t = useSiteText(CHROME_TEXT);
  const common = useSiteText(COMMON_TEXT);
  return (
    <EditionSwitch
      edition="arknights"
      place={place}
      emblem={<ContentArt src={getFactionIconPath('Rhodes Island')!} data-glyph="brand" aria-hidden="true" />}
      mascot={endministrator}
      mascotAlt={t('edition.mascot')}
      text={{ status: common('beta'), labelTitle: t('edition.labelTitle'), bubble: t('edition.bubble'), go: t('edition.go') }}
    >
      {children}
    </EditionSwitch>
  );
}
