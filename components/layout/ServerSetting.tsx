import { SERVER_IDS } from '@/lib/account-import/yostar';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { SERVER_TIME, serverOffsetLabel } from '@/lib/time/servers.mjs';
import { chooseSiteServer, useSiteServer } from '@/lib/time/siteServer';
import { COMMON_TEXT } from '@/components/ui/strings';
import { CHROME_TEXT } from './strings';

/**
 * The game server the site follows, in Settings: its clock and daily reset, and when events,
 * banners and maintenance start and end. It is the same choice the reset label in the header
 * steps through, said in words.
 *
 * Its own setting, apart from the language: a reader can read Japanese and play on Global, and
 * each server keeps its own time and reset (said on each choice's tooltip; a line of text under
 * the choices made the menu taller than its popover, and the language choice below scrolled out
 * of sight). Only servers the site holds a calendar for are offered
 * (lib/account-import/yostar SERVER_IDS).
 */
export default function ServerSetting() {
  const t = useSiteText(CHROME_TEXT);
  const common = useSiteText(COMMON_TEXT);
  const server = useSiteServer();
  return <>
    <p className="label-tag">{t('settings.server')}</p>
    <div className="site-server-options" role="group" aria-label={t('settings.server')}>
      {SERVER_IDS.map(id => (
        <button key={id} type="button" className="filter-chip" aria-pressed={id === server} onClick={() => chooseSiteServer(id)}
          title={t('clock.resetTitle', { server: common(`server.${id}`), hour: String(SERVER_TIME[id].resetHour).padStart(2, '0'), offset: serverOffsetLabel(id) })}>{common(`server.${id}`)}</button>
      ))}
    </div>
  </>;
}
