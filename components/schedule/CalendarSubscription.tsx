import { useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import type { CalendarServer } from '@/lib/schedule/calendarFeed';
import { COMMON_TEXT } from '@/components/ui/strings';
import { withNodes } from '@/lib/i18n/messageNodes';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { SCHEDULE_TEXT } from './strings';

export default function CalendarSubscription({ server, birthdays, collabs = true, onClose }: { server: CalendarServer; birthdays: boolean; collabs?: boolean; onClose: () => void }) {
  const [includePredicted, setIncludePredicted] = useState(true);
  const [includeBirthdays, setIncludeBirthdays] = useState(birthdays);
  const [includeCollabs, setIncludeCollabs] = useState(collabs);
  const [copied, setCopied] = useState('');
  const text = useSiteText(SCHEDULE_TEXT);
  const common = useSiteText(COMMON_TEXT);
  const serverName = common(`server.${server}`);
  const path = `/api/calendar.ics?server=${server}&predicted=${includePredicted ? '1' : '0'}&birthdays=${includeBirthdays ? '1' : '0'}&collabs=${includeCollabs ? '1' : '0'}`;
  const url = typeof window === 'undefined' ? path : `${window.location.origin}${path}`;
  const webcal = url.replace(/^https?:/, 'webcal:');
  return <ImportDialog title={text('sync.title')} className="calendar-subscription-dialog" onClose={onClose}>
    <div className="calendar-subscription-body">
      <p>{withNodes(params => text('sync.intro', params), { server: <strong>{serverName}</strong> })}</p>
      <div className="calendar-subscription-options">
        <label className="check"><input type="checkbox" checked={includeCollabs} onChange={event => { setIncludeCollabs(event.currentTarget.checked); setCopied(''); }} />{text('sync.collabs')}</label>
        <label className="check"><input type="checkbox" checked={includePredicted} onChange={event => { setIncludePredicted(event.target.checked); setCopied(''); }} />{text('sync.predicted')}</label>
        <label className="check"><input type="checkbox" checked={includeBirthdays} onChange={event => { setIncludeBirthdays(event.target.checked); setCopied(''); }} />{text('sync.birthdays')}</label>
      </div>
      <div className="calendar-subscription-legend support-copy">
        <p><strong>{text('sync.confirmed')}</strong><span>{text('sync.confirmedNote', { server: serverName })}</span></p>
        <p><strong>{text('sync.datamined')}</strong><span>{text('sync.dataminedNote', { server: serverName })}</span></p>
        <p><strong>{text('sync.predictedTag')}</strong><span>{text('sync.predictedNote')}</span></p>
        {server !== 'en' && <p><strong>{text('sync.predictedTag')}</strong><span>{text('sync.fallbackNote')}</span></p>}
      </div>
      {includeCollabs && <p className="hint">{text('sync.collabsNote')}</p>}
      <div className="calendar-subscription-connect">
        <label className="calendar-subscription-url">{text('sync.url')}
          <input type="text" readOnly value={url} onFocus={event => event.currentTarget.select()} />
        </label>
        <div className="calendar-subscription-actions">
          <a href={webcal} className="btn primary btn-sm">{text('sync.subscribe')}</a>
          <button type="button" className="ghost" onClick={async () => {
            try { await navigator.clipboard.writeText(url); setCopied(text('sync.copied')); }
            catch { setCopied(text('sync.copyFailed')); }
          }}>{text('sync.copy')}</button>
        </div>
        <span role="status" className="visually-hidden">{copied}</span>
        {copied && <p className="hint">{copied}</p>}
        <div className="calendar-subscription-help support-copy">
          <p><strong>{text('sync.google')}</strong>{text('sync.googleSteps')}</p>
          <p><strong>{text('sync.apple')}</strong>{text('sync.appleSteps')}</p>
          <p>{text('sync.paste')}</p>
        </div>
      </div>
      <div className="calendar-subscription-download">
        <a href={`${path}&download=1`} download={`arkpedia-${server}.ics`} className="ghost">{text('sync.download')}</a>
        <span className="support-copy">{text('sync.downloadNote')}</span>
      </div>
    </div>
  </ImportDialog>;
}
