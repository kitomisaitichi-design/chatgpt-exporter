import test from 'node:test';
import assert from 'node:assert/strict';
import {newJob,extractAttachments,nativePointerId,mergeEntry} from '../ChatGPT-Exporter-English-Edge/core.mjs';
import {Engine} from '../ChatGPT-Exporter-English-Edge/engine.mjs';
import {attachmentBatch} from '../ChatGPT-Exporter-English-Edge/attachment-batch.mjs';
import {observeChatFiles,sharedFileBudget,rememberFileResult,createFileLookup,retryLinkedFile,
  restorePointerIds,replaceAttachmentReferences,fileReferences} from '../ChatGPT-Exporter-English-Edge/file-links.mjs';
import {LibraryQueue,libraryState,processLibrary,libraryWork} from '../ChatGPT-Exporter-English-Edge/library.mjs';
import {ContentStore,contentHash} from '../ChatGPT-Exporter-English-Edge/file-intelligence.mjs';
import {SavedCatalog,findExistingFile,validateSavedCopy,resolveLibraryFile} from '../ChatGPT-Exporter-English-Edge/local-reuse.mjs';
import {VerificationQueue} from '../ChatGPT-Exporter-English-Edge/verification-queue.mjs';
import {queueSummary} from '../ChatGPT-Exporter-English-Edge/queue-summary.mjs';
import {scanTranscriptInventory} from '../ChatGPT-Exporter-English-Edge/local-detection.mjs';
import {localCopyCandidates,verifyLocalCopy} from '../ChatGPT-Exporter-English-Edge/local-files.mjs';

const scope={key:'fixture-key',user:'fixture'},cid='sample-conversation',id='file_00000042';
const now=1700000000000,path='attachments/a.png',sha256='a'.repeat(64),other='b'.repeat(64);
const noop=async()=>{},miss=async()=>null;
function fixture(options={}){
  const job=newJob(scope,{passive:false,verify:false,...options},now);
  job.sources=[];
  libraryState(job,now).nextScanAt=now+3600000;
  return job;
}
const asset={id,name:'picture.png',mime:'image/png',size:4};
const saved={...asset,fileId:id,libraryId:'library-item',path,sha256,status:'saved'};

test('embedded pages with the same label and no file route terminate across bounded passes and restart',async()=>{
  const preview={filename:'page.png',asset_pointer:'sediment://'+id+'#page.jpg',content_type:'image_asset_pointer'};
  const body={mapping:{one:{message:{content:{parts:[preview,{...preview,size:17},
    ...Array.from({length:30},(_,i)=>({file_id:'file_large'+i,name:'large.bin',size:12000000,mime:'application/octet-stream'}))]}}},
    two:{message:{content:{parts:[preview,{...preview,asset_pointer:'sediment://'+id}]}}}}};
  assert.equal(nativePointerId(preview.asset_pointer),null);
  const files=extractAttachments(body);
  assert.equal(files.length,34);
  assert.equal(new Set(files.map(f=>f.key)).size,34);
  assert.equal(files.at(-1).id,id);
  let job=fixture(),transfers=0;
  job.entries[cid]={id:cid,status:'saved',attachments:[]};
  const io={checkpoint:noop,validate:miss,find:miss,search:miss,now:()=>now,transfer:async f=>{
    assert.equal(f.id,id);transfers++;
    return {result:{status:'manual',autoRetry:false}};
  }};
  for(let i=0;i<2;i++){
    const entry=job.entries[cid],assets=extractAttachments(body);
    observeChatFiles(job,cid,assets,now);
    const out=await attachmentBatch(job,entry,assets,cid,io,{maxTransfers:1,maxItems:25});
    replaceAttachmentReferences(job,entry,out);
    assert.equal(out.some(f=>f.batchPending),i===0);
    assert.equal(createFileLookup(job).references.length,new Set(fileReferences(job)).size);
    job=structuredClone(job);
  }
  assert.equal(transfers,1);
  assert.equal(job.entries[cid].attachments.filter(f=>!f.id && f.status==='manual').length,3);
  const legacy={key:'sediment://'+id,attempts:2,parked:true};
  job.entries[cid].attachments.push(legacy);
  assert.equal(restorePointerIds(job),1);
  assert.equal(restorePointerIds(job),0);
  assert.equal(legacy.id,id);
  assert.equal(legacy.parked,true);
});

test('Library and chat aliases share deadlines, retry budget and explicit retry across reopen',async()=>{
  const job=fixture();
  const lib=job.library.entries[id]={...asset,status:'pending',fileId:id};
  const chat={...asset,sourceKind:'chat',sourceConversationId:cid};
  job.entries[cid]={id:cid,status:'saved',attachments:[chat],attachmentScannedAt:now};
  let time=now,requests=0;
  const engine=new Engine(job,{now:()=>time,save:noop,report:noop,
    libraryDownload:async()=>{requests++;return {status:'deferred',httpStatus:404};}});
  const queue=new LibraryQueue(job);
  await processLibrary(engine,libraryWork(job,time,queue));
  assert.equal(lib.attempts,1);
  assert.equal(queue.next(time+1),null);
  assert.equal(queueSummary(job,time+1).next,time+120000);
  assert.equal(new LibraryQueue(structuredClone(job)).next(time+119999),null);
  const io={now:()=>time,checkpoint:noop,find:miss,validate:miss,search:miss,transfer:async()=>{
    requests++;return {result:{status:'unavailable'},failure:true};
  }};
  const entry=job.entries[cid];
  const attempt=async()=>attachmentBatch(job,entry,[{...chat}],cid,io);
  const [waiting]=await attempt();
  assert.equal(waiting.retryAt,now+120000);
  assert.equal(requests,1);
  time+=120000;
  assert.ok(queue.next(time));
  assert.equal((await attempt())[0].parked,true);
  assert.equal(requests,2);
  assert.equal(queue.next(time),null);
  const restored=structuredClone(job),file=restored.library.entries[id];
  assert.equal(sharedFileBudget(restored,file).parked,true);
  assert.equal(retryLinkedFile(restored,file,time+1),true);
  assert.equal(file.attempts,0);
  assert.equal(restored.entries[cid].attachmentPending,true);
  assert.ok(new LibraryQueue(restored).next(time+1));
});

test('new references respect linked failure memory, local work and preferences in queue breakdown',()=>{
  const job=fixture();
  job.entries[cid]={id:cid,status:'pending',retryAt:now+1000};
  const entries=job.library.entries;
  entries[id]={...asset,status:'pending'};
  entries.other={id:'file_other',status:'deferred',retryAt:now+10,localPending:true};
  entries.zip={id:'file_zip',name:'package.zip',status:'pending',size:50500000};
  const queue=new LibraryQueue(job);
  assert.equal(queue.next(now).id,id);
  job.options.prioritizeArchives=true;
  assert.equal(queue.next(now).id,'file_zip');
  job.options.downloadImages=false;
  queue.next(now);
  const q=queueSummary(job,now);
  assert.equal(q.excluded,1);
  assert.equal(q.local,1);
  assert.equal(q.chatWaits,1);
  assert.equal(q.next,now+10);
  job.options.downloadImages=true;
  queue.next(now);
  assert.equal(entries[id].status,'pending');
  observeChatFiles(job,cid,[{...asset,attempts:2,parked:true,status:'unavailable'}],now);
  assert.ok(queueSummary(job,now).shared);
  assert.equal(queue.next(now).id,'file_zip');
  job.options.mode='index-only';
  assert.equal(queueSummary(job,now).ready,0);
});

test('one read per path credits only compatible claims, repairs are visible to the queue',async()=>{
  const job=fixture();
  const refs=[saved,{...saved,id:'alias',sha256:other},{...saved,id:'unsigned',sha256:null},
    {...saved,id:'old',sha256:other,historical:true}].map(f=>({...f}));
  for(const f of refs)job.library.entries[f.id]=f;
  const lookup=createFileLookup(job),queue=new VerificationQueue(lookup);
  let reads=0;
  assert.equal(queue.remaining,1);
  const repairs=await queue.turn(job,lookup,async f=>{reads++;f.sha256=sha256;return true;},noop);
  assert.equal(reads,1);
  assert.equal(repairs,3);
  assert.equal(queue.remaining,0);
  assert.deepEqual(refs.map(f=>f.status),['saved','pending','pending','unavailable']);
  assert.equal(lookup.byPath.get(path).size,1);
  assert.equal(queueSummary(job,now).ready,2);
});

test('same paths and version history cannot accumulate ghost records in the lookup',()=>{
  const job=fixture();
  const file={...saved,sourceKind:'chat',sourceConversationId:cid};
  observeChatFiles(job,cid,[file]);
  const lookup=createFileLookup(job);
  for(let i=0;i<20;i++){
    rememberFileResult(job,file,{status:'saved',path,sha256:i%2?sha256:other});
  }
  assert.equal(Object.keys(job.fileLinks.sources).length,3);
  assert.equal(lookup.references.length,new Set(fileReferences(job)).size);
  assert.equal(lookup.references.filter(f=>f.historical).length,2);
});

test('source and catalog reuse require one version or an explicit digest and readable content',async()=>{
  const f=new File(['abcd'],'a.png'),digest=await contentHash(f);
  const original={...saved,sha256:digest,updated:100};
  const row={...original,native_file_id:id,library_file_id:saved.libraryId,source_refs:[{kind:'library'}]};
  const data={schema:'chatgpt-library-index/v1',scope_key:scope.key,entries:[row]};
  const catalog=new SavedCatalog(data,scope.key);
  const job=fixture();
  let bytes=f;
  const store=new ContentStore(()=>job,{read:async p=>{assert.equal(p,path);return bytes;}});
  const find=async(file,ref=catalog)=>findExistingFile(file,store,ref,9999);
  assert.equal(await find(asset,new SavedCatalog(data,'different')),null);
  assert.equal((await find(asset)).path,path);
  assert.equal(await find({...asset,refresh:true}),null);
  assert.equal(await find({...asset,updated:200}),null);
  const chat={...asset,size:15,sourceKind:'chat',sourceConversationId:cid};
  const hit=await find(chat);
  assert.equal(hit.source,'library-original');
  assert.equal(hit.chatReportedSize,15);
  assert.equal((await validateSavedCopy(chat,{...hit,id},store)).path,path);
  assert.equal(await find({...chat,library_file_id:'different'}),null);
  assert.equal(await find({...chat,mime:'text/plain'}),null);
  job.library.entries[id]=original;
  const conflict=new SavedCatalog({...data,entries:[row,{...row,sha256:other}]},scope.key);
  assert.equal(await find(chat,conflict),null);
  assert.equal(await find(asset,conflict),null);
  assert.equal((await find({...asset,remoteSha256:digest},conflict)).path,path);
  bytes=new File(['dcba'],'a.png',{lastModified:f.lastModified+1});
  assert.equal(await find(asset),null);
  assert.equal(await validateSavedCopy(chat,hit,store),null);
  const noRoute=await resolveLibraryFile({...chat,id:null},job.options,store,catalog,miss);
  assert.equal(noRoute.status,'manual');
  assert.equal(noRoute.autoRetry,false);
});

test('same-size candidates across folders with contradictory ID hashes require an expected hash',async()=>{
  const file=new File(['test'],'sample',{lastModified:9});
  const digest=await contentHash(file),handle={getFile:async()=>file};
  const c={handle,source:'backup',path,size:4,lastModified:9,identities:[{id,sha256:digest}]};
  const d={...c,source:'other',identities:[{id,sha256:other}]};
  const index={index:new Map(),byHash:new Map(),byId:new Map([[id,new Set([c,d])]]),bySize:new Map()};
  assert.deepEqual(localCopyCandidates(index,asset),[]);
  assert.equal(localCopyCandidates(index,{...asset,remoteSha256:digest})[0],c);
  let hashes=0;
  index.verifiedCopy=()=>({blob:file,hash:digest});
  const hash=async blob=>{hashes++;return contentHash(blob);};
  assert.equal(await verifyLocalCopy(c,asset,index,hash),file);
  assert.equal(hashes,0);
  handle.getFile=async()=>new File(['edit'],'sample',{lastModified:10});
  assert.equal(await verifyLocalCopy(c,asset,index,hash),null);
  assert.equal(hashes,1);
});

test('local-only runs batch reconstructible links, never pace downloads and never redo on restart',async()=>{
  const job=fixture();
  let saves=0,reads=0,requests=0;
  for(let i=0;i<128;i++){
    const id='file_item'+i;
    job.library.entries[id]={id,status:'pending',size:5,name:id+'.txt'};
  }
  const io={now:()=>now,save:async()=>{saves++;},report:noop,libraryList:noop,
    libraryResolve:async()=>{reads++;return {status:'saved',path,sha256,size:5};},
    libraryDownload:async()=>{requests++;throw Error('unexpected network');}};
  await new Engine(job,io).run();
  assert.equal(job.status,'complete');
  assert.equal(reads,128);
  assert.ok(saves<10);
  await new Engine(structuredClone(job),io).run();
  assert.equal(requests,0);
  assert.equal(reads,128);
});

function memoryRoot(tree){
  const absent=()=>{throw new DOMException('Absent','NotFoundError');};
  const dir=(name,items)=>({
    kind:'directory',name,
    async *values(){yield* Object.values(items);},
    async *entries(){yield* Object.entries(items);},
    async getDirectoryHandle(k){return items[k]?.kind==='directory'?items[k]:absent();},
    async getFileHandle(k){return items[k]?.kind==='file'?items[k]:absent();}
  });
  const make=(name,value)=>value instanceof File?
    {name,kind:'file',async getFile(){return value;},async isSameEntry(h){return h===this;}}:
    dir(name,Object.fromEntries(Object.entries(value).map(([k,v])=>[k,make(k,v)])));
  return make('root',tree);
}
const hashData=d=>contentHash(new Blob([JSON.stringify(d)]));
test('a matched list timestamp survives a second scan but never masks a later server update',async()=>{
  const data={id:cid,update_time:30,mapping:{node:{}}};
  const digest=await hashData(data);
  const previous={id:cid,update_time:50,content_hash:digest,status:'saved',saved_at:now,json:'json/body.json'};
  const index={schema:'chatgpt-conversation-index/v1',scope:scope.key,entries:[previous]};
  const root=memoryRoot({'conversation-index.json':new File([JSON.stringify(index)],'conversation-index.json'),
    json:{'body.json':new File([JSON.stringify(data)],'body.json')}});
  const job=fixture(),engine=new Engine(job,{save:noop});
  let cache;
  for(let i=0;i<2;i++){
    const inventory=await scanTranscriptInventory(root,scope.key,{hashData,cache});
    cache=inventory.cache;
    if(i)assert.equal(inventory.stats.reused,1);
    await engine.reconcileInventory([...inventory.entries.values()]);
    mergeEntry(job,{id:cid,update_time:50});
    assert.equal(job.entries[cid].status,'saved');
    assert.equal(job.entries[cid].refresh,false);
  }
  mergeEntry(job,{id:cid,update_time:51});
  assert.equal(job.entries[cid].refresh,true);
  assert.equal(job.entries[cid].status,'pending');
});

test('missing local JSON requeues once, failed refresh and verified retirement remain separate',async()=>{
  const job=fixture(),engine=new Engine(job,{save:noop});
  job.entries[cid]={id:cid,status:'saved',contentHash:sha256};
  const inventory=[{id:cid,indexStatus:'saved',contentHash:sha256},
    {id:'old-refresh',indexStatus:'failed',lastFailureAt:now,contentHash:other,validated:true,diskBacked:true},
    {id:'viewer-gone',deletion_verified:true,remote_deleted_at:now,validated:true,diskBacked:true}];
  await engine.reconcileInventory(inventory);
  await engine.reconcileInventory(inventory);
  assert.equal(job.entries[cid].status,'pending');
  assert.equal(job.entries['old-refresh'].status,'failed');
  assert.equal(job.entries['viewer-gone'].status,'viewer-deleted');
});

test('attachment slices reuse only the current revision, discard completed routes and re-read on interruption',async()=>{
  const job=fixture(),entry=job.entries[cid]={id:cid,status:'saved',contentHash:sha256,attachmentPending:true};
  let reads=0,passes=0,t=now;
  const io={now:()=>t,save:noop,report:noop,cacheGet:async()=>{
    reads++;
    return {data:{id:cid,mapping:{msg:{message:{content:{parts:[
      {...asset,download_url:'https://example.test/private-temporary-link/'+reads}
    ]}}}}}};
  },attachments:async(entry,data,base,before,{assets})=>{
    passes++;
    assert.equal(assets[0].status,undefined);
    assert.equal(assets[0].urls[0].endsWith('/'+reads),true);
    assets[0].status='saved';
    return [{id,status:passes===6?'manual':'deferred',batchPending:passes!==6}];
  }};
  const worker=new Engine(job,io);
  await worker.processAttachments(entry);
  await worker.processAttachments(entry);
  assert.equal(reads,1);
  entry.contentHash=other;
  await worker.processAttachments(entry);
  assert.equal(reads,2);
  t+=130000;
  await worker.processAttachments(entry);
  assert.equal(reads,3);
  const after=new Engine(job,io);
  await after.processAttachments(entry);
  await after.processAttachments(entry);
  assert.equal(reads,4);
  assert.equal(entry.attachmentPending,false);
  assert.equal(after.attachmentSlices.size,0);
  assert.doesNotMatch(JSON.stringify(job),/private-temporary-link/);
});

test('an older cache summary cannot reopen a failed update or make a missing JSON look saved',async()=>{
  const job=fixture(),engine=new Engine(job,{save:noop});
  const disk={id:cid,contentHash:sha256,validated:true,diskBacked:true,update_time:4,
    indexStatus:'failed',indexUpdateTime:6,savedAt:now-1,lastFailureAt:now};
  const cached={id:cid,cacheBacked:true,contentHash:sha256,update_time:4,origin:'local cache'};
  for(let i=0;i<2;i++)await engine.reconcileInventory([cached,disk]);
  assert.equal(job.entries[cid].status,'failed');
  assert.equal(job.entries[cid].update_time,6);
  assert.equal(job.entries[cid].lastFailureAt,now);
  mergeEntry(job,{id:cid,update_time:7});
  assert.equal(job.entries[cid].status,'pending');
});

test('a changed canonical JSON cannot replace its own expected digest on repeated inventory',async()=>{
  const data={id:cid,update_time:30,mapping:{node:{}}};
  const original={...data,mapping:{untouched:{}}};
  const digest=await hashData(original);
  const previous={id:cid,update_time:30,content_hash:digest,status:'saved',saved_at:now,json:'json/body.json'};
  const index={schema:'chatgpt-conversation-index/v1',scope:scope.key,entries:[previous]};
  const root=memoryRoot({'conversation-index.json':new File([JSON.stringify(index)],'conversation-index.json'),
    json:{'body.json':new File([JSON.stringify(data)],'body.json')}});
  const job=fixture(),engine=new Engine(job,{save:noop});
  const inventory=await scanTranscriptInventory(root,scope.key,{hashData});
  for(let i=0;i<2;i++)await engine.reconcileInventory([...inventory.entries.values()]);
  assert.equal(job.entries[cid].contentHash,digest);
  assert.equal(job.entries[cid].status,'failed');
  assert.match(job.entries[cid].error,/SHA-256/);
  const repaired={...inventory.entries.get(cid),contentHash:digest};
  await engine.reconcileInventory([repaired]);
  assert.equal(job.entries[cid].status,'saved');
});

test('catalog-only recovery respects account boundaries, native ownership, parked failures and existing queue state',()=>{
  const row={...saved,native_file_id:id,library_file_id:saved.libraryId,source_refs:[{kind:'library'}]};
  const index={schema:'chatgpt-library-index/v1',scope_key:scope.key,entries:[
    row,{...row,id:'file_old',native_file_id:'file_old',historical:true},
    {...row,id:'file_chat',native_file_id:'file_chat',source_refs:[{kind:'chat'}]},
    {...row,id:'file_parked',native_file_id:'file_parked',status:'unavailable',attempts:2},
    {...row,id:'file_bad',native_file_id:'file_bad',path:'attachments/../other'},
    {...row,id:'__proto__',native_file_id:'__proto__',library_file_id:null}
  ]};
  const job=fixture(),catalog=new SavedCatalog(index,scope.key);
  assert.equal(catalog.recoverLibrary(newJob({key:'foreign'})),0);
  assert.equal(new SavedCatalog({...index,total:42},scope.key).recoverLibrary(job),0);
  assert.equal(catalog.recoverLibrary(job),3);
  const entries=job.library.entries;
  assert.equal(entries[id].status,'pending');
  assert.equal(entries[id].sha256,sha256);
  assert.equal(entries.file_parked.parked,true);
  assert.equal(entries.file_bad.status,'manual');
  assert.equal(entries.file_bad.path,null);
  assert.equal(entries.file_chat,undefined);
  delete entries.file_parked;
  assert.equal(catalog.recoverLibrary(job),0);
});

test('a conflict retry writes recovered bytes separately and only once',async()=>{
  const data={id:cid,update_time:30,mapping:{}};
  const digest=await hashData(data);
  const job=fixture({attachments:false});
  const entry=job.entries[cid]={id:cid,status:'pending',localConflict:true,basename:'original',contentHash:digest,
    update_time:30,savedAt:now};
  let requests=0;
  const writes=[];
  const engine=new Engine(job,{save:noop,report:noop,cachePut:noop,cacheGet:async()=>({data,hash:digest}),
    hash:hashData,request:async()=>{requests++;},write:async(p,s)=>writes.push(p)});
  await engine.process(entry);
  assert.equal(requests,0);
  assert.equal(writes.length,2);
  assert.ok(writes.every(p=>p.includes('Recovered_')&&!p.includes('original')));
  assert.equal(entry.localConflict,false);
  assert.equal(entry.status,'saved');
});

test('preflight pacing and result are durable even when local-only checkpoints are batched',async()=>{
  const job=fixture();
  job.library.entries[id]={...asset,status:'pending',fileId:id};
  const history=[];
  const engine=new Engine(job,{now:()=>now,save:async j=>history.push([j.pace.next,j.library.entries[id].status]),
    report:noop,libraryResolve:miss,libraryDownload:async(file,before)=>{
      await before();
      assert.ok(history.at(-1)[0]>now);
      return {status:'deferred',httpStatus:404};
    }});
  await processLibrary(engine,libraryWork(job,now));
  assert.equal(history.length,2);
  assert.equal(history.at(-1)[1],'deferred');
  assert.equal(job.library.entries[id].attempts,1);
});

test('local rescan leaves unresolved items queued without a transfer, and bulk retry keeps retired rows',async()=>{
  const {retryLinkedFiles}=await import('../ChatGPT-Exporter-English-Edge/file-links.mjs');
  const job=fixture(),entry={id:cid,attachments:[],status:'saved'};
  job.entries[cid]=entry;
  const files=[{...asset},{...asset,id:'file_parked',attempts:2,status:'unavailable',parked:true}];
  observeChatFiles(job,cid,files);
  let requests=0;
  const io={checkpoint:noop,validate:miss,find:miss,search:miss,transfer:async()=>{requests++;}};
  const results=await attachmentBatch(job,entry,files,cid,io,{localOnly:true});
  replaceAttachmentReferences(job,entry,results);
  assert.equal(requests,0);
  assert.equal(results[0].status,'deferred');
  assert.equal(results[0].attempts,0);
  assert.equal(results[1].parked,true);
  const retired={id:'file_gone',status:'viewer-deleted',parked:true};
  const unchanged={...saved};
  assert.equal(retryLinkedFiles(job,[retired,unchanged,results[1]],now),true);
  assert.equal(unchanged.status,'saved');
  assert.equal(retired.status,'viewer-deleted');
  assert.equal(results[1].attempts,0);
  assert.equal(entry.attachmentPending,true);
});
