import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import SegmentedControl, { type SegmentOption } from '@/components/ui/SegmentedControl';
import { useContentUrl } from '@/lib/content/context';
import { eventStartRows, startCardCaption, type ClockFormat, type EventStartCard } from '@/lib/home/eventStartTimes';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { eventStartWords } from './eventStartWords';
import { SCHEDULE_TEXT } from './strings';

const CLOCK_FORMAT_KEY = 'arkpedia:event-start-clock';

type Picture = { blob: Blob; src: string; width: number; height: number };
type Preview = { format: ClockFormat; picture: Picture | null };

export default function EventStartTimesDialog({ card, onClose }: { card: EventStartCard; onClose: () => void }) {
  const resolve = useContentUrl();
  const text = useSiteText(SCHEDULE_TEXT);
  const locale = useSiteLocale();
  const official = useOfficialRecordNames();
  const words = useMemo(() => eventStartWords(text, locale), [text, locale]);
  // A game event by the game's own name in the reader's language, as the schedule shows it.
  const officialTitle = card.event ? official.event(card.event) : null;
  const title = officialTitle ? officialTitle.replace(/^\[[^\]]+\]\s*/, '') : card.title;
  const clockFormats: SegmentOption<ClockFormat>[] = [
    { value: '12h', label: text('start.clock12') },
    { value: '24h', label: text('start.clock24') },
  ];
  const artwork = card.artwork ? resolve(card.artwork) : null;
  const [format, setFormat] = useState<ClockFormat>(() => {
    try { return window.localStorage.getItem(CLOCK_FORMAT_KEY) === '24h' ? '24h' : '12h'; }
    catch { return '12h'; }
  });
  const rows = useMemo(() => eventStartRows(card.instant, format, words), [card.instant, format, words]);
  const caption = startCardCaption(card, format, words);
  const imageLabel = text('start.imageLabel');
  const [textView, setTextView] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [attempt, setAttempt] = useState(0);
  const image = format === preview?.format ? preview.picture : null;
  const failed = format === preview?.format && !preview.picture;
  const previousPicture = preview?.picture;

  useEffect(() => {
    let closed = false;
    void (async () => {
      try {
        const { drawEventStartImage } = await import('@/lib/home/eventStartImage');
        const picture = await drawEventStartImage({ ...card, title }, rows, artwork, caption, imageLabel);
        if (closed) return;
        setPreview({ format, picture: { ...picture, src: URL.createObjectURL(picture.blob) } });
      } catch { if (!closed) setPreview({ format, picture: null }); }
    })();
    return () => { closed = true; };
  }, [card, title, rows, artwork, caption, imageLabel, format, attempt]);

  useEffect(() => () => { if (previousPicture) URL.revokeObjectURL(previousPicture.src); }, [previousPicture]);

  function changeFormat(choice: ClockFormat) {
    setFormat(choice);
    try { window.localStorage.setItem(CLOCK_FORMAT_KEY, choice); }
    catch { /* The current dialog still keeps the selection. */ }
  }

  return <ImportDialog title={text('start.title', { event: title })} className="account-dialog-fit event-start-dialog" onClose={onClose}>
    <div className="event-start-content">
      {textView ? <div className="event-start-table-scroll" role="region" aria-label={text('start.table')} tabIndex={0}>
        <table className="event-start-table">
          <caption>{caption}</caption>
          <thead><tr><th scope="col">{text('start.time')}</th><th scope="col">{text('start.date')}</th><th scope="col">{text('start.places')}</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.key}>
            <td>{row.time}</td><td>{row.date}</td><td>{row.places.join(' · ')}</td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="event-start-picture" aria-busy={!image && !failed}
        style={previousPicture ? { '--event-start-ratio': `${previousPicture.width} / ${previousPicture.height}` } as CSSProperties : undefined}>
        {image ? <ContentImg src={image.src} width={image.width} height={image.height} alt={text('start.alt', { event: title, caption })} />
          : failed ? <div><p role="alert">{text('start.failed')}</p><button type="button" className="btn btn-sm" onClick={() => { setPreview(null); setAttempt(value => value + 1); }}>{text('start.retry')}</button></div>
            : <p className="hint" role="status">{text('start.preparing')}</p>}
      </div>}
      <div className="event-start-actions">
        <SegmentedControl label={text('start.clock')} options={clockFormats} value={format} onChange={changeFormat} />
        <div className="event-start-file-actions">
          <button type="button" className="btn ghost btn-sm" onClick={() => setTextView(value => !value)}>{textView ? text('start.viewImage') : text('start.viewText')}</button>
          <button type="button" className="btn primary btn-sm" disabled={!image} onClick={() => {
            if (image) downloadBlob(image.blob, `${card.title.replace(/[\\/:*?"<>|]/g, '')} start times (${format}).png`);
          }}>{text('start.save')}</button>
        </div>
      </div>
    </div>
  </ImportDialog>;
}
