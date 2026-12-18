import { siteTablesStaticProps } from '@/lib/content/server';
import AccountBoards from '@/components/account/AccountBoards';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import { useAccountActions } from '@/components/account/AccountActions';
import CloudAccountPanel from '@/components/account/CloudAccountPanel';
import ProfileAvatar from '@/components/account/ProfileAvatar';
import { ACCOUNT_TEXT } from '@/components/account/strings';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { useEditionHref } from '@/lib/edition/pageEdition';
import { useSiteText } from '@/lib/i18n/useSiteText';
import styles from '@/components/account/EndfieldAccount.module.css';

export default function EndfieldAccount() {
  const text = useSiteText(ACCOUNT_TEXT);
  const actions = useAccountActions();
  const sync = useCloudSync();
  const href = useEditionHref();
  const local = sync.status === 'unavailable';

  return <>
    <PageMeta title={text('page.metaTitle')} description={text('endfield.description')} path={href('/account')} noindex />
    <PageHeader eyebrow={text('endfield.eyebrow')} title={text(local ? 'page.titleLocal' : 'page.title')} className={styles.heading} slim
      actions={<>
        <button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={() => actions.open('import')}>{text('page.importExport')}</button>
        <button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={() => actions.open('settings')}>{text('page.settings')}</button>
      </>} />
    <main>
      <div className={styles.content}>
        <div className={styles.profile}>
          <ProfileAvatar size={64} fallbackSize={42} />
          {local
            ? <section className="op-section"><h2>{text('cloud.title')}</h2><p className="hint">{text('endfield.guest')}</p></section>
            : <CloudAccountPanel hideSettingsButton onOpenSettings={() => actions.open('settings')} />}
        </div>
        <AccountBoards />
      </div>
    </main>
  </>;
}

export const getStaticProps = siteTablesStaticProps;
