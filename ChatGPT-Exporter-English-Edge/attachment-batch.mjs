import {archivePriority,downloadLimit} from './archive-downloads.mjs';
import {carryAttachment} from './attachment-state.mjs';
import {sharedFileBudget,rememberFileResult} from './file-links.mjs';
import {isImage,validHash} from './file-intelligence.mjs';
import {safeName,attachmentIdentity as key} from './core.mjs';
import {localStorageFailure} from './local-io.mjs';

// Only process the bounded slice. Preserve already parked, manual and saved
// decisions beyond the cursor, including when a network turn yields early.
export async function attachmentBatch(job,entry,assets,basename,io,{maxTransfers=Infinity,maxItems=Infinity,localOnly=false}={}){
  if(!assets.length)return [];
  const order=job.options.prioritizeArchives?
    assets.slice().sort((a,b)=>Number(archivePriority(b,job.options))-Number(archivePriority(a,job.options))):assets;
  const cursor=Math.max(0,(entry.attachmentCursor || 0)%assets.length);
  const previous=new Map((entry.attachments || []).map(a=>[key(a),a]));
  const now=io.now || Date.now;
  const results=[];
  let transfers=0;
  const remaining=(start,options)=>{
    entry.attachmentCursor=(cursor+start)%order.length;
    for(let i=start;i<order.length;i++){
      const f=order[(cursor+i)%order.length];
      results.push(carryAttachment(f,previous.get(key(f)),options));
    }
  };
  for(let i=0;i<order.length;i++){
    if(i>=maxItems){remaining(i);break;}
    await io.checkpoint();
    const asset=order[(cursor+i)%order.length],prior=previous.get(key(asset));
    entry.attachmentCursor=(cursor+i+1)%order.length;
    const maxBytes=downloadLimit(asset,job.options);
    const push=(result,failure=false)=>{
      const {urls,asset_pointer,download_url,download_link,...metadata}=asset;
      results.push(rememberFileResult(job,asset,{...metadata,...result},{failure,now:now()}));
    };
    if(prior?.path || validHash(asset.remoteSha256)){
      const record=prior?.path?prior:{...prior,name:asset.name,id:asset.id,
        path:'attachments/'+basename+'/'+safeName(asset.name || asset.id || 'attachment',120),source:'existing-local'};
      const verified=await io.validate(asset,record);
      if(verified){push(verified);continue;}
    }
    if(job.options.downloadImages===false && isImage(asset)){
      push({status:'manual',imageExcluded:true,autoRetry:false});continue;
    }
    const linked=await io.find(asset,maxBytes);
    if(linked){push(linked);continue;}
    const budget=sharedFileBudget(job,asset);
    const retired=prior?.localWriteSkipped ||
      prior?.autoRetry===false && ['unavailable','permission-unavailable'].includes(prior.status);
    if(localOnly && (budget.parked || retired) && (asset.size==null || asset.size<=maxBytes)){
      const found=await io.search(asset);
      if(found?.status==='saved'){push(found);continue;}
    }
    if(budget.parked){
      push({status:'unavailable',...budget,autoRetry:false,error:'Parked after two shared file attempts. Retry this file to resume.'});continue;
    }
    if(retired){
      push(prior);continue;
    }
    if(asset.size!=null && asset.size>maxBytes){
      push({status:'skipped-too-large',sizeLimited:true,autoRetry:false});continue;
    }
    const local=await io.search(asset);
    if(local){push(local);continue;}
    if(!asset.id && !asset.library_file_id && !asset.urls?.length){
      push({status:'manual',autoRetry:false,error:'No standalone download route. Open the original message to inspect this embedded item.'});
      continue;
    }
    if(budget.retryAt>now()){
      push({status:'deferred',...budget,autoRetry:true,error:'Waiting for the linked file to retry.'});
      continue;
    }
    if(localOnly){
      push({status:'deferred',...budget,batchPending:true,autoRetry:true});
      continue;
    }
    if(transfers>=maxTransfers){
      remaining(i,{yielded:true,batchPending:true,error:'Attachment batch yielded its turn to other ready queues.'});
      break;
    }
    try{
      const {result,failure}=await io.transfer(asset,maxBytes);
      transfers++;
      push(result,failure);
    }catch(e){
      if(e.name==='Paused' || localStorageFailure(e))throw e;
      if(e.name==='YieldAttachments'){
        remaining(i,{yielded:true,batchPending:!!e.batchPending,error:e.message});break;
      }
      transfers++;
      const status=e.status===429?'rate-limited':[401,403,409].includes(e.status)?'permission-unavailable':e.status===404?'unavailable':'deferred';
      push({status,error:e.message || String(e),autoRetry:status==='rate-limited' || status==='deferred'},status!=='rate-limited');
    }
  }
  return results;
}
