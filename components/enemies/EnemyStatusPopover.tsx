import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import type { EnemyStatusOperatorGroup } from '@/lib/enemies/statusOperators';
import { operatorHref } from '@/lib/operators/operatorHref';
import { ENEMIES_TEXT } from '@/components/enemies/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { enemyStatusWord } from './enemyWords';

export default function EnemyStatusPopover({
  status,
  group,
  immune,
  children,
}: {
  status: string;
  group: EnemyStatusOperatorGroup;
  immune: boolean;
  children: React.ReactNode;
}) {
  const { open, setOpen, close, buttonRef, menuRef, menuStyle } = useAnchoredPopover(320);
  const t = useSiteText(ENEMIES_TEXT);

  return <div className="enemy-status-popover">
    <button
      ref={buttonRef}
      type="button"
      className="enemy-status-trigger"
      aria-expanded={open}
      aria-haspopup="dialog"
      onClick={() => setOpen(value => !value)}
    >
      {children}
      <svg aria-hidden="true" viewBox="0 0 12 12"><path d="m3 4.5 3 3 3-3" /></svg>
    </button>
    {open && createPortal(<div
      ref={menuRef}
      role="dialog"
      aria-label={t('status.label', { status: enemyStatusWord(t, status) })}
      className="enemy-status-menu"
      style={menuStyle}
    >
      <div className="enemy-status-menu-head">
        <div><strong>{enemyStatusWord(t, status)}</strong><span>{t(immune ? 'status.immune' : 'status.applicable')}</span></div>
      </div>
      <div className="enemy-status-operator-list">
        {group.operators.map(operator => <Link
          prefetch={false}
          key={operator.name}
          href={operatorHref(operator.name, null)}
          className="enemy-status-operator"
          onClick={close}
        >
          <Image src={operator.icon} alt="" width={38} height={38} />
          <span>{operator.name}</span>
          {operator.sourceLabel && <small title={operator.sourceTitle || operator.sourceLabel}>
            {operator.sourceIcon && <Image className="enemy-status-source-icon" src={operator.sourceIcon} alt="" width={22} height={22} />}
            {operator.sourceLabel}
          </small>}
        </Link>)}
      </div>
      <Link prefetch={false} className="enemy-status-more" onClick={close} href={`/techniques?q=${encodeURIComponent(group.technique)}`}>
        {t('status.viewAll')}
        <span aria-hidden="true">→</span>
      </Link>
    </div>, document.body)}
  </div>;
}
