import { useEffect, useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import type { Floor2Layout } from '@/lib/is-planner/floorRoute';
import { floorData, type FieldGuide, type FloorMaps } from '@/lib/is-planner/guide';
import { scanBoard } from '@/lib/is-planner/liveFloor';
import { readFloorObservation, type FloorObservation } from '@/lib/is-planner/mapCapture';
import { gameWindow, drawFrame } from '@/lib/is-planner/liveWindow';
import { FloorPosition, type Position } from './FloorPosition';
import { FLOOR as F, coord, startCell, targets } from './floorStrings';
import css from './FloorCapture.module.css';

const words = {
  open: 'Read map', title: 'Read the floor map', file: 'Choose screenshot', screen: 'Capture window',
  guide: 'Start on the first tile, or set your position for a close-up.',
  noMarker: 'The player marker is unclear. Keep the white corners in view and try another image.',
  back: 'Back',
  privacy: 'One frame, processed on this device. No image is saved or sent.',
  unsupported: 'Window capture is unavailable here. Use a PNG, JPEG or WebP screenshot.',
  reading: 'Reading map…', invalid: 'Choose a valid PNG, JPEG or WebP screenshot under 20 MB.',
  stopped: 'Capture stopped. Choose just the game window or use a screenshot.',
  uncertain: 'No clear match. Choose a start for the layout only. Use Set position to read a close-up.',
  check: 'Check the starting tile and destination against your game.',
  saved: 'This floor has a saved map. Open that floor to review it or start over.',
  manual: 'Choose a different start', coordinates: 'A1 is bottom left.',
};

type Props = { guide: FieldGuide; floor: number; maps: FloorMaps; choose: (layout: Floor2Layout, observation?: FloorObservation) => void };

export function ObservationSummary({ result }: { result: FloorObservation }) {
  return <p>{F.position} · {coord(result.current, result.layout.width)}　{F.energy} · {result.energy ?? F.unknown}　{F.recognized} · {Object.keys(result.nodes).length}</p>;
}

async function screenshot(canvas: HTMLCanvasElement, file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size >= 20_000_000) throw new Error();
  const bitmap = await createImageBitmap(file);
  try {
    return drawFrame(canvas, bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

async function windowFrame(canvas: HTMLCanvasElement, controller: AbortController) {
  const { video } = await gameWindow(controller.signal, () => controller.abort());
  return drawFrame(canvas, video, video.videoWidth, video.videoHeight);
}

function Reader({ floor, guide, maps, choose, close }: Props & { close: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const request = useRef<AbortController | null>(null);
  const [message, setMessage] = useState('');
  const [detected, setDetected] = useState(floor);
  const { layouts, width } = floorData(guide, detected)!;
  const [preview, setPreview] = useState(false);
  const [align, setAlign] = useState(false);
  const [start, setStart] = useState<number>();
  const [match, setMatch] = useState<FloorObservation>();
  const busy = message === words.reading;
  const supported = typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  useEffect(() => {
    const target = canvas.current;
    return () => {
      request.current?.abort();
      if (target) target.width = 0;
    };
  }, []);

  async function read(file?: File) {
    const target = canvas.current!;
    const controller = new AbortController();
    request.current = controller;
    setMessage(words.reading);
    setPreview(false);
    setAlign(false);
    setStart(undefined);
    setMatch(undefined);
    try {
      const frame = file ? await screenshot(target, file) : await windowFrame(target, controller);
      if (controller.signal.aborted) return;
      const { found: suggestion, hud } = scanBoard(frame, guide, floor);
      const next = suggestion ? suggestion.layout.floor ?? 2 : hud && floorData(guide, hud) ? hud : floor;
      setDetected(next);
      if (maps[next]) return setMessage(F.floor + ' ' + next + ' · ' + words.saved);
      setMatch(suggestion);
      setMessage(suggestion ? words.check : words.uncertain);
      setPreview(true);
    } catch {
      if (request.current === controller) setMessage(file ? words.invalid : words.stopped);
    } finally {
      controller.abort();
      request.current = null;
    }
  }

  function locate({ layout, current }: Position) {
    const target = canvas.current;
    if (!target) return;
    const frame = target.getContext('2d')!.getImageData(0, 0, target.width, target.height);
    const reading = readFloorObservation(frame, layouts, layout, current);
    if (!reading || reading.current !== current) return setMessage(words.noMarker);
    setMatch(reading);
    setMessage(words.check);
    setAlign(false);
  }

  const options = align ? [] : match ? [match.layout] : layouts.filter(layout => startCell(layout, width) === start);
  return <ImportDialog title={words.title} onClose={close}>
    <div className={css.capture}>
      <p>{words.guide}</p>
      <div className={css.controls}>
        {supported && <button type="button" className="btn" disabled={busy} onClick={() => void read()}>{words.screen}</button>}
        <input type="file" ref={input} hidden accept="image/png,image/jpeg,image/webp" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read(file);
        }} />
        <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>{words.file}</button>
      </div>
      {!supported && <p className="hint">{words.unsupported}</p>}
      <p className="hint">{words.privacy}</p>
      <canvas ref={canvas} hidden={!preview} aria-label={words.title} />
      <p role="status">{preview && <strong>{F.floor} {detected} · </strong>}{message}</p>
      {align && <FloorPosition layouts={layouts} pick={locate} />}
      {preview && !match && !align && <>
        <p>{words.coordinates}</p>
        <div className={css.controls}>
          {[...new Set(layouts.map(l => startCell(l, width)))].map(id =>
            <button key={id} type="button" className="filter-chip" aria-pressed={start === id}
              aria-label={F.startAt + ' ' + coord(id, width)} onClick={() => setStart(id)}>{coord(id, width)}</button>)}
        </div>
      </>}
      {match && !align && <ObservationSummary result={match} />}
      {options.map(layout => <button type="button" key={layout.id} className="btn primary" onClick={() => choose(layout, match)}>
        {F.use} {layout.id} · {F.start} {coord(layout.start, layout.width)} · {targets(layout)}
      </button>)}
      {preview && <div className={css.controls}>
        <button type="button" className="btn" onClick={() => {
          setAlign(!align);
          setMessage(align ? match ? words.check : words.uncertain : F.marker);
        }}>{align ? words.back : F.setPosition}</button>
        {match && !align && <button type="button" className="btn ghost" onClick={() => { setMatch(undefined); setMessage(F.setup); }}>
          {words.manual}
        </button>}
      </div>}
    </div>
  </ImportDialog>;
}

export default function FloorCapture(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>{words.open}</button>
    {open && <Reader {...props} close={() => setOpen(false)} />}
  </>;
}
