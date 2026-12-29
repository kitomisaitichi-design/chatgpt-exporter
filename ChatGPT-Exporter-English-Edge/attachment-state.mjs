// Persist repair decisions independently of the transcript/discovery state.
export const ATTACHMENT_STATE_REVISION = 1;
// A batch boundary must not turn an already terminal result into ready work.
// Transient failures keep their own retry time while the cursor advances.
export function carryAttachment(asset,prior,{yielded=false,batchPending=true,error=null}={}){
  if(prior && (!asset.remoteSha256 || asset.remoteSha256===(prior.remoteSha256 || prior.sha256)) &&
    (asset.size==null || prior.size==null || Number(asset.size)===Number(prior.size) || Number(asset.size)===Number(prior.chatReportedSize) || asset.remoteSha256 && asset.remoteSha256===prior.sha256)){
    if(prior.status==='saved' || prior.parked || prior.localWriteSkipped ||
      ['unavailable','permission-unavailable','manual','skipped-too-large','rate-limited'].includes(prior.status) ||
      prior.status==='deferred' && !prior.batchPending && !prior.localPending && !prior.yielded){
      return prior.batchPending?{...prior,batchPending:false}:prior;
    }
  }
  return {name:asset.name,id:asset.id,...(asset.attachmentKey?{attachmentKey:asset.attachmentKey}:{}),
    ...(asset.remoteSha256?{remoteSha256:asset.remoteSha256}:{}),status:'deferred',size:asset.size ?? null,error,
    autoRetry:true,yielded,batchPending};
}
export function repairAttachmentEntry(entry, force=false) {
  if(!force && entry.attachmentStateRevision>=ATTACHMENT_STATE_REVISION)return false;
  let work=false;
  for(const a of entry.attachments || []) {
    if(a.status==='skipped-too-large')continue;
    a.previousStatus=a.status;
    a.status=a.status==='saved'?'unverified':'deferred';
    a.autoRetry=true;
    if(a.status==='deferred')a.error='Queued for the corrected attachment routes.';
    work=true;
  }
  entry.attachmentStateRevision=ATTACHMENT_STATE_REVISION;
  if(work || entry.status==='saved'){
    // Scan even entries without records: a legacy scan may have omitted assets.
    entry.attachmentPending=true;entry.attachmentRetryAt=0;entry.attachmentScannedAt=0;
    work=true;
  }
  return work;
}
export function mergeInventoryAttachments(entry,item) {
  // A disk index is a recovery fallback. Never roll live repair/retry/validation
  // decisions back to an older snapshot on every engine start.
  if(entry.attachmentStateRevision>=ATTACHMENT_STATE_REVISION || entry.attachmentScannedAt || entry.attachments?.length)return;
  if(Array.isArray(item.attachments))entry.attachments=item.attachments;
  entry.attachmentStateRevision=item.attachmentStateRevision || 0;
  entry.attachmentScannedAt=item.attachmentScannedAt || 0;
  entry.attachmentPending=!!item.attachmentPending;
  entry.attachmentRetryAt=item.attachmentRetryAt || 0;
  if(entry.attachmentStateRevision<ATTACHMENT_STATE_REVISION)repairAttachmentEntry(entry);
  else if(entry.attachments?.some(a=>a.status==='saved')){
    // Even a current index cannot prove that its files still exist in a newly
    // selected/restored folder. Validate saved records once in this live state.
    for(const a of entry.attachments)if(a.status==='saved')a.status='unverified';
    entry.attachmentPending=true;entry.attachmentRetryAt=0;entry.attachmentScannedAt=0;
  }
}
