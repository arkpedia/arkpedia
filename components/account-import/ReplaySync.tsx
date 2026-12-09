import { useState } from 'react';
import { useImportDiagnostics } from '@/lib/account-import/importDiagnostics';
import InfoPopover from '@/components/ui/InfoPopover';
import { useReplayDownloads } from '@/lib/replays/DownloadProvider';
import { readReplays } from '@/lib/replays/store';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';
import { ACCOUNT_IMPORT_TEXT } from './strings';

/** A stage ID as the game writes one: the same in every language. */
const STAGE_EXAMPLE='main_00-01';

export default function ReplaySync({busy}:{busy:boolean}) {
  const {info,ready,running,phase,message,count,issues,cloud,eligible,setCloud,selected:refreshStage,setSelected:setRefreshStage,run,pause}=useReplayDownloads();
  const [exportError,setExportError]=useState(false);
  const text=useSiteText(ACCOUNT_IMPORT_TEXT),common=useSiteText(COMMON_TEXT);
  const diagnostics=useImportDiagnostics();
  async function exportSaved(){if(!info)return;try{const records=await readReplays(info.namespace);downloadBlob(new Blob([JSON.stringify({version:1,records})],{type:'application/json'}),'arkpedia-auto-deploys.json');}catch{setExportError(true);}}
  return <section className="replay-sync" aria-label={text('replays.region')}>
    <div className="data-dialog-acts replay-sync-heading"><strong>{text('replays.title')}</strong><InfoPopover label={text('replays.howLabel')}>
      <p>{text('replays.how1')}</p>
      <p>{text('replays.how2')}</p>
      <p>{text('replays.how3')}</p>
      <p>{text('replays.how4')}</p>
      <p>{text('replays.how5')}</p>
    </InfoPopover></div>
    <p className="hint">{info?text('replays.summary',{server:common(`server.${info.server}`),available:info.available.toLocaleString('en-US'),saved:count.toLocaleString('en-US')}):text('replays.notYet')}</p>
    <label className="check"><input type="checkbox" checked={cloud} disabled={!eligible||running||busy} onChange={e=>setCloud(e.target.checked)}/>{text('replays.include')}</label>
    {!eligible&&<p className="hint">{text('replays.ineligible')}</p>}
    {(info||running||count>0)&&<div className="data-dialog-acts">
      <button type="button" className="primary btn-sm" disabled={(!ready&&!running)||busy||phase==='pausing'} onClick={()=>{setExportError(false);if(running)pause();else void run();}}>{phase==='pausing'?text('replays.pausing'):running?text('replays.pause'):refreshStage.trim()?text('replays.refresh'):text('replays.sync')}</button>
      <button type="button" className="ghost btn-sm" disabled={!count||running||busy} onClick={()=>void exportSaved()}>{text('replays.export')}</button>
    </div>}
    <p className="import-copy">{text('replays.background')}</p>
    {diagnostics&&<details><summary>{text('replays.oneStage')}</summary><label>{text('replays.stageId')}<input type="text" aria-label={text('replays.stageIdLabel')} value={refreshStage} onChange={e=>setRefreshStage(e.target.value)} placeholder={STAGE_EXAMPLE} disabled={running||busy}/></label><p className="hint">{text('replays.allStages')}</p></details>}
    {(exportError||message)&&<p className="hint" role="status">{exportError?text('replays.exportFailed'):message}</p>}
    {issues.length>0&&<details><summary>{text('replays.skipped',{count:issues.length})}</summary>
      <p className="hint">{text('replays.skippedAbout')}</p>
      <ul>{issues.map(issue=><li key={issue.stageId}><strong>{issue.stageId}</strong>: {issue.reason}</li>)}</ul>
    </details>}
  </section>;
}
