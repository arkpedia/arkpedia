import Link from 'next/link';
import { useRouter } from 'next/router';
import { ICONS } from '@/components/layout/NavIcons';
import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { chartTitle } from '@/lib/tier-list/chart';
import { chartStores } from '@/lib/tier-list/chartStore';
import { tierListStores } from '@/lib/tier-list/store';
import BoardLibrary, { BoardChevron } from './BoardLibrary';
import { ACCOUNT_TEXT } from './strings';
import styles from './Boards.module.css';

const paths = { tier: '/polls/tier-list', chart: '/polls/chart-maker' };

export default function AccountBoards() {
  const text = useSiteText(ACCOUNT_TEXT);
  const router = useRouter();
  const edition = usePageEdition();
  const href = useEditionHref();
  const [tier] = tierListStores[edition].use();
  const [chart] = chartStores[edition].use();
  return <section className={`op-section ${styles.boards}`}>
    <h2>{text(`boards.${edition}`)}</h2>
    {(['tier', 'chart'] as const).map(kind => <Link key={kind} href={href(paths[kind])} className={styles.board} prefetch={false}>
      <span className="site-nav-icon" aria-hidden="true">{kind === 'tier' ? ICONS.tiers : ICONS.axes}</span>
      <strong>{text(`boards.${kind}`)}</strong>
      <span className="hint">{kind === 'tier' ? tier.title : chartTitle(chart)}</span>
      <BoardChevron />
    </Link>)}
    <BoardLibrary onOpened={kind => { void router.push(href(paths[kind])); }} />
    <p className="hint">{text('boards.backup')}</p>
  </section>;
}
