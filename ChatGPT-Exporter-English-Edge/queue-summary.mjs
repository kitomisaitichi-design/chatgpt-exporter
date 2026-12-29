import {queueFiles,fileCanRun} from './library.mjs';
import {createFileLookup,sharedFileBudget} from './file-links.mjs';

// Classify references using the same eligibility and shared failure budget
// as the scheduler. A catalog may merge multiple references into one row.
export function queueSummary(job,now=Date.now()){
  const result={ready:0,waiting:0,local:0,parked:0,shared:0,manual:0,excluded:0,disabled:0,
    chats:0,passes:0,chatWaits:0,next:0,discovery:0};
  if(!job)return result;
  const options=job.options || {},lookup=createFileLookup(job);
  const deadline=t=>{if(t>now && (!result.next || t<result.next))result.next=t;};
  const indexOnly=options.mode==='index-only';
  for(const e of Object.values(job.entries || {})){
    const pass=e.status==='saved' && options.attachments!==false && (!e.attachmentScannedAt || e.attachmentPending);
    if(indexOnly || (!pass && e.status!=='pending'))continue;
    const at=pass?e.attachmentRetryAt:e.retryAt;
    if(at>now){result.chatWaits++;deadline(at);}
    else result[pass?'passes':'chats']++;
  }
  for(const s of [...(job.sources || []),...(options.library===false||indexOnly?[]:job.library?.sources || [])]){
    if(s.done || s.error && s.failures>=3)continue;
    if(s.error && s.retryAt>now)deadline(s.retryAt);
    else result.discovery++;
  }
  for(const f of queueFiles(job)){
    if(f.status==='saved' || f.status==='viewer-deleted')continue;
    if(f.imageExcluded){result.excluded++;continue;}
    if(f.status==='manual' || f.external){result.manual++;continue;}
    if(f.parked || f.attempts>=2){result.parked++;continue;}
    if(!fileCanRun(f))continue;
    if(indexOnly || options.library===false || f.sourceKind==='chat' && options.attachments===false){result.disabled++;continue;}
    const budget=sharedFileBudget(job,f,lookup);
    if(budget.parked){result.shared++;continue;}
    if(f.localPending){result.local++;deadline(f.retryAt);continue;}
    const retryAt=Math.max(f.retryAt || 0,budget.retryAt);
    if(retryAt>now){result.waiting++;deadline(retryAt);continue;}
    result.ready++;
  }
  return result;
}
