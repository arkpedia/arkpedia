import { useReplayDownloads } from '@/lib/replays/DownloadProvider';
import { useAccountActions } from '@/components/account/AccountActions';
import XButton from '@/components/ui/XButton';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_IMPORT_REPLAY_TEXT } from './replayStrings';

export default function ReplayDownloadBar(){
  const job=useReplayDownloads(),actions=useAccountActions(),text=useSiteText(ACCOUNT_IMPORT_REPLAY_TEXT);
  if(!job.visible)return null;
  return <section className="replay-download-bar panel" aria-label={text('replays.barRegion')}>
    <div className="replay-download-status"><strong>{text('replays.title')}</strong><p className="hint" role="status">{job.message}</p></div>
    <div className="data-dialog-acts">
      {job.running?<button type="button" className="ghost btn-sm" disabled={job.phase==='pausing'} onClick={job.pause}>{job.phase==='pausing'?text('replays.pausing'):text('replays.pause')}</button>
        :job.ready&&job.phase!=='complete'&&<button type="button" className="primary btn-sm" onClick={()=>void job.run()}>{job.phase==='error'?text('replays.retry'):text('replays.resume')}</button>}
      <button type="button" className="ghost btn-sm" onClick={()=>actions.open('import')}>{job.ready?text('replays.details'):text('replays.importToResume')}</button>
      {!job.running&&<XButton label={text('replays.dismiss')} onClick={job.dismiss} />}
    </div>
  </section>;
}
