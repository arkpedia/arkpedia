import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { BOARD_LIBRARY_KEY } from '@/lib/tier-list/boardKeys';
import { parseBoardLibrary } from '@/lib/tier-list/savedBoards';
import { chartTitle, type ChartState } from '@/lib/tier-list/chart';
import { chartStores } from '@/lib/tier-list/chartStore';
import { CHART_TEXT } from '@/lib/tier-list/chartStrings';
import { BOARD_LIMIT, BOARD_NAME_LIMIT, deleteBoard, saveBoard, useSavedBoards, type BoardKind, type SavedBoard } from '@/lib/tier-list/library';
import type { TierListState } from '@/lib/tier-list/state';
import { tierListStores } from '@/lib/tier-list/store';
import ImportDialog from './ImportDialog';
import { ACCOUNT_TEXT } from './strings';
import styles from './Boards.module.css';

type Draft = { kind: 'tier'; state: TierListState } | { kind: 'chart'; state: ChartState };
type Pending = { action: 'open' | 'update' | 'delete'; board: SavedBoard };

export function BoardChevron() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m7 4 6 6-6 6" /></svg>;
}

function BoardReceipt({ board }: { board: SavedBoard }) {
  const text = useSiteText(ACCOUNT_TEXT);
  const sync = useCloudSync();
  const data = sync.status === 'ready' && sync.remote?.personalSync ? sync.remote.data[BOARD_LIBRARY_KEY] : null;
  const confirmed = useMemo(() => parseBoardLibrary(data)?.some(entry =>
    entry.id === board.id && entry.updatedAt === board.updatedAt && entry.edition === board.edition
  ), [board, data]);
  return <p role="status">{text(confirmed ? 'boards.synced' : 'boards.saved', { name: board.name })}</p>;
}

function BoardStatus({ onClose }: { onClose?: () => void }) {
  const text = useSiteText(ACCOUNT_TEXT);
  const sync = useCloudSync();
  const href = useEditionHref();
  const enabled = sync.status === 'ready' && sync.remote?.personalSync;
  const action = sync.status === 'ready' ? 'saving.personalSync.label' : sync.status === 'signed-out' ? 'boards.signIn' : 'boards.manage';
  return <p className="hint">
    {text(enabled ? 'boards.sync' : 'boards.local')}{' '}
    {!enabled && sync.status !== 'loading' && sync.status !== 'unavailable' &&
      <Link href={href('/account?settings=saving')} prefetch={false} onClick={onClose}>{text(action)}</Link>}
  </p>;
}

export function BoardSaveButton({ draft, onOpened }: { draft: Draft; onOpened: () => void }) {
  const text = useSiteText(ACCOUNT_TEXT);
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <button type="button" className="btn-sm ghost" aria-haspopup="dialog" onClick={() => setOpen(true)}>{text('boards.library')}</button>
    {open && <ImportDialog title={text(draft.kind === 'tier' ? 'boards.title.tier' : 'boards.title.chart')} onClose={close} className={styles.library}>
      <BoardLibrary draft={draft} onOpened={() => { close(); onOpened(); }} onClose={close} />
    </ImportDialog>}
  </>;
}

/** The editor can create and update copies. The private profile opens either kind in its own maker. */
export default function BoardLibrary({ draft, onOpened, onClose }: {
  draft?: Draft; onOpened: (kind: BoardKind) => void; onClose?: () => void;
}) {
  const text = useSiteText(ACCOUNT_TEXT);
  const chartText = useSiteText(CHART_TEXT);
  const edition = usePageEdition();
  const boards = useSavedBoards(edition).filter(board => !draft || board.kind === draft.kind);
  const [name, setName] = useState(() => (draft?.kind === 'tier' ? draft.state.title : draft ? chartTitle(draft.state) : '').slice(0, BOARD_NAME_LIMIT));
  const [pending, setPending] = useState<Pending | null>(null);
  const [savedId, setSavedId] = useState('');
  const saved = boards.find(board => board.id === savedId);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const reset = () => { setSavedId(''); setNotice(''); setError(''); setPending(null); };
  const save = (label: string, id?: string) => {
    if (!draft) return;
    reset();
    const result = saveBoard(edition, draft.kind, label, draft.state, id);
    if (!result.ok) { setError(text(`boards.error.${result.error}`)); return; }
    setSavedId(result.id);
    if (!id) setName('');
  };
  const confirm = ({ action, board }: Pending) => {
    reset();
    // Another tab or account refresh may have updated the copy while the prompt was open.
    if (!boards.some(b => b.id === board.id && b.updatedAt === board.updatedAt)) {
      setError(text('boards.error.missing'));
      return;
    }
    if (action === 'update') save(board.name, board.id);
    else if (action === 'delete') {
      const result = deleteBoard(edition, board.id);
      if (!result.ok) setError(text(`boards.error.${result.error}`));
      else setNotice(text('boards.deleted', { name: board.name }));
    } else {
      const written = board.kind === 'tier' ? tierListStores[edition].write(board.state) : chartStores[edition].write(board.state);
      if (written) onOpened(board.kind);
      else setError(text('boards.error.storage'));
    }
  };

  return <>
    {draft && <>
      <form className={styles.save} onSubmit={event => { event.preventDefault(); save(name); }}>
        <input type="text" maxLength={BOARD_NAME_LIMIT} placeholder={text('boards.name')} aria-label={text('boards.name')}
          value={name} onChange={event => { setName(event.target.value); reset(); }} />
        <button type="submit" className="btn-sm primary" disabled={!name.trim()}>{text('boards.save')}</button>
      </form>
      <p className="hint">{text('boards.hint', { limit: BOARD_LIMIT })} {draft.kind === 'chart' && text('boards.hintChart')}</p>
    </>}
    {error && <p role="alert">{error}</p>}
    {saved && <BoardReceipt board={saved} />}
    {notice && <p role="status">{notice}</p>}
    {!!boards.length && <div className={styles.copies}>
      <h3 className="label-tag">{text('boards.copies')}</h3>
      {boards.map(board => <div key={board.id} className={styles.copy}>
        <button type="button" className={`btn-bare ${styles.open}`} aria-label={text('boards.openName', { name: board.name })} aria-haspopup="dialog" onClick={() => setPending({ action: 'open', board })}>
          <strong>{board.name}</strong>
          <span className="hint">{board.kind === 'tier' ? text('boards.tier') : chartText(`kinds.${board.state.kind}`)}</span>
          <BoardChevron />
        </button>
        {draft && <button type="button" className="btn-sm ghost" aria-label={text('boards.updateName', { name: board.name })} aria-haspopup="dialog" onClick={() => setPending({ action: 'update', board })}>{text('boards.update')}</button>}
        <button type="button" className="btn-sm ghost" aria-label={text('boards.deleteName', { name: board.name })} aria-haspopup="dialog" onClick={() => setPending({ action: 'delete', board })}>{text('boards.delete')}</button>
      </div>)}
    </div>}
    <BoardStatus onClose={onClose} />
    {pending && <ImportDialog title={text(`boards.confirm.${pending.action}`, { name: pending.board.name })} onClose={reset} className={styles.prompt}>
      <p>{text(pending.action === 'delete' ? 'boards.remove' : pending.action === 'update' ? 'boards.overwrite' : `boards.replace.${pending.board.kind}`)}</p>
      <div className={styles.actions}>
        <button type="button" className="btn-sm ghost" onClick={reset}>{text('dataDialog.cancel')}</button>
        {pending.action === 'delete'
          ? <button type="button" className="btn-sm danger" onClick={() => confirm(pending)}>{text('boards.delete')}</button>
          : <button type="button" className="btn-sm primary" onClick={() => confirm(pending)}>{text(`boards.${pending.action}`)}</button>}
      </div>
    </ImportDialog>}
  </>;
}
