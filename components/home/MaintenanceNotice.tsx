import { SERVER_IDS } from '@/lib/account-import/records';
import { currentMaintenance, maintenanceLine, type RegionalMaintenance } from '@/lib/home/maintenance';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { HOME_TEXT } from './strings';

/** The home page's word about a server maintenance announced in game, while it is still to come
 *  or under way. Rendered from the page's props and the request clock, so the first paint and
 *  hydration agree, and the page never grows under the reader after it loads.
 *
 *  Every server's notice is in the markup, and CSS shows the site's server's (front.css, by the
 *  <html data-site-server> the boot script in _document sets before the first paint): the
 *  server is the reader's own choice, which the server-side render cannot know, and swapping the
 *  notice after hydration would move the page. */
export default function MaintenanceNotice({ maintenance, now }: { maintenance: RegionalMaintenance; now: number }) {
  const t = useSiteText(HOME_TEXT), common = useSiteText(COMMON_TEXT);
  return (
    <>
      {SERVER_IDS.map(server => {
        const current = currentMaintenance(maintenance[server] ?? [], now);
        if (!current.length) return null;
        return (
          <aside key={server} className="panel maintenance-notice" data-server={server} aria-label={t('maintenance.label')}>
            {current.map(window => { const line = maintenanceLine(window, now, server); return (
              <p key={window.startAt}>
                <span className="maintenance-notice-dot" aria-hidden="true" />
                <span>{t(line.underway ? 'maintenance.underway' : 'maintenance.planned', { start: line.start, end: line.end, zone: line.zone, server: common(`server.${server}`) })}</span>
                {' '}<a href={window.url} target="_blank" rel="noopener noreferrer">{t('maintenance.notice')} <ExternalLinkIcon /></a>
              </p>
            ); })}
          </aside>
        );
      })}
    </>
  );
}
