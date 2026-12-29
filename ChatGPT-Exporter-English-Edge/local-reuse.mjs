import {readLocalJSON} from './local-detection.mjs';
import {safeContentPath,validHash,isImage} from './file-intelligence.mjs';
import {compatibleFile,fileIds,relatedFiles,conflictingIdentity} from './file-links.mjs';
import {validId,epoch,ATTACHMENT_MAX_BYTES} from './core.mjs';
import {ARCHIVE_FILE_LIMIT,isArchiveName,downloadLimit} from './archive-downloads.mjs';
import {libraryState,libraryPath} from './library.mjs';

function add(map,key,value){
  if(!key)return;
  if(!map.has(key))map.set(key,[]);
  map.get(key).push(value);
}

// Scope the lookup to one selected directory and account. Catalog rows are
// candidates only. In particular expected_path is never evidence of a save.
export class SavedCatalog {
  constructor(index,scope){
    this.byId=new Map();
    this.byHash=new Map();this.versions=new Map();
    if(!scope || index?.scope_key!==scope || index.schema!=='chatgpt-library-index/v1' ||
       !Array.isArray(index.entries) || index.total!=null && index.total!==index.entries.length)return;
    this.scope=scope;
    this.rows=index.entries;
    for(const row of index.entries){
      const sha256=validHash(row?.sha256);
      if(!sha256 || row.status!=='saved' || !safeContentPath(row.path))continue;
      const candidate={id:row.id,fileId:row.native_file_id || row.file_id,libraryId:row.library_file_id,
        sha256,size:row.size,path:row.path,updated:row.updated,mime:row.mime,historical:!!row.historical,
        library:!!row.library_file_id && row.source_refs?.some?.(r=>r?.kind==='library')};
      add(this.versions,candidate.fileId,candidate);
      add(this.byHash,sha256,candidate);
      if(!row.historical)for(const id of fileIds(candidate))add(this.byId,id,candidate);
    }
  }
  // Rebuild a missing Library inventory only. Never promote a retained chat
  // reference to a Library upload or replace newer browser retry decisions.
  recoverLibrary(job){
    if(!this.rows || job.scope?.key!==this.scope || Object.keys(job.library?.entries || {}).length)return 0;
    const state=libraryState(job);
    const native=value=>typeof value==='string' && /^[a-zA-Z0-9_-]{1,180}$/.test(value) && !(value in Object.prototype)?value:null;
    let restored=0;
    for(const row of this.rows){
      if(!row || row.historical || !Array.isArray(row.source_refs) ||
         !row.source_refs.some(ref=>ref?.kind==='library' && ref.presence!=='previous-version'))continue;
      const fileId=native(row.native_file_id || row.file_id),libraryId=native(row.library_file_id);
      const id=fileId || libraryId;
      if(!id || row.id!==id || Object.hasOwn(state.entries,id))continue;
      const saved=row.status==='saved',path=saved && safeContentPath(row.path)?row.path:null;
      const sha256=saved?validHash(row.sha256):null;
      const attempts=Number.isInteger(row.attempts)?Math.max(0,Math.min(2,row.attempts)):0;
      const parked=!saved && (!!row.parked || attempts>=2);
      const status=row.status==='viewer-deleted'?'viewer-deleted':parked?'unavailable':
        saved && path && sha256?'pending':saved?'manual':
        ['pending','manual','unavailable','deferred'].includes(row.status)?row.status:'manual';
      const failedAt=epoch(row.last_failure_at);
      state.entries[id]={id,fileId,libraryId,status,path,sha256,remoteSha256:validHash(row.remote_sha256),
        name:String(row.name || id).slice(0,1024),mime:typeof row.mime==='string'?row.mime:null,
        size:Number.isSafeInteger(row.size) && row.size>=0?row.size:null,updated:row.updated,created:row.created,
        uploaded:row.uploaded,firstModified:row.first_modified,firstSeenAt:row.first_seen_at,
        parent:native(row.parent),savedAt:row.saved_at,sourceKind:'library',
        conversationIds:Array.isArray(row.conversation_ids)?row.conversation_ids.filter(validId):[],
        attempts:saved?0:attempts,parked,parkedAt:row.parked_at,lastFailureAt:row.last_failure_at,
        lastFailureStatus:row.last_failure_status,retryAt:status==='deferred' && failedAt?failedAt+120000:0,
        imageExcluded:!!row.image_excluded,error:saved && status==='manual'?'No verified catalog path and hash. Check this file manually.':row.error};
      restored++;
    }
    return restored;
  }
  static async read(root,scope){
    let directory;
    try{directory=await root.getDirectoryHandle('attachments');}
    catch(e){if(e.name==='NotFoundError')return new SavedCatalog(null,scope);throw e;}
    return new SavedCatalog(await readLocalJSON(directory,'library-index.json',128*1024*1024),scope);
  }
  *candidates(file,hash){
    if(hash){yield* this.byHash.get(hash) || [];return;}
    if(file.refresh)return;
    for(const id of fileIds(file)){
      for(const candidate of this.byId.get(id) || []){
        if(compatibleFile(file,candidate))yield candidate;
      }
    }
  }
}

// Chat image pointers may describe a rendition. Link to the verified
// Library original only for an unambiguous, current native identity. Keep
// the chat byte count so the next observation doesn't invent a new version.
async function libraryImage(file,store,catalog,maxBytes){
  const native=file.fileId || file.id;
  if(file.sourceKind!=='chat' || !file.sourceConversationId || file.refresh || file.historical ||
     !/^file[-_][a-zA-Z0-9_-]{6,195}$/.test(native || '') || file.id && file.id!==native ||
     !/^image\//.test(file.mime || '') || file.remoteSha256 || file.sha256 || !file.size)return null;
  const job=store.getJob(),peers=relatedFiles(job,file,store.references());
  const versions=catalog?.versions?.get(native) || [];
  const current=job.library?.entries?.[native];
  const original=current || versions.find(f=>f.library && !f.historical);
  const digest=validHash(original?.sha256);
  if(!original || !digest || !safeContentPath(original.path) || original.historical || original.refresh ||
     current && current.status!=='saved' || original.fileId!==native || !original.libraryId ||
     !/^image\//.test(original.mime || '') || original.size==null || original.size>maxBytes ||
     file.mime!=='image/unknown' && file.mime!==original.mime ||
     (file.libraryId || file.library_file_id) && (file.libraryId || file.library_file_id)!==original.libraryId ||
     epoch(file.updated)>epoch(original.updated))return null;
  for(const other of [...peers,...versions]){
    if((other.fileId || other.id)!==native)continue;
    if(other.refresh || [other.remoteSha256,other.sha256].some(x=>validHash(x) && validHash(x)!==digest))return null;
  }
  try{
    await store.checkpoint();
    const {blob,hash}=await store.inspect(original.path,maxBytes);
    if(hash!==digest || blob.size!==Number(original.size))return null;
    return {status:'saved',source:'library-original',refresh:false,path:original.path,sha256:hash,
      size:blob.size,chatReportedSize:file.size,mime:original.mime,duplicate:true,duplicateOf:original.id};
  }catch(e){
    if(!['NotFoundError','TypeMismatchError'].includes(e.name) && e.code!=='INVALID_LOCAL_FILE')throw e;
    return null;
  }
}

export async function findExistingFile(file,store,catalog,maxBytes,{probeDestination=true}={}){
  const hash=validHash(file.remoteSha256) || (!file.refresh && validHash(file.sha256));
  if(file.refresh && !hash)return null;
  const candidates=hash?catalog?.candidates(file,hash) || []:[...(catalog?.candidates(file,null) || [])];
  const peers=relatedFiles(store.getJob(),file,store.references());
  if(!hash && candidates.length && conflictingIdentity(file,[...peers,...candidates]))return null;
  const peer=await store.findFor(file,{maxBytes,peers});
  if(peer)return peer;
  const original=await libraryImage(file,store,catalog,maxBytes);
  if(original)return original;
  const checked=new Set();
  const direct=hash && probeDestination ? [{path:file.path,sha256:hash},{path:libraryPath(file),sha256:hash}] : [];
  for(const group of [candidates,direct])for(const candidate of group){
    const {path,sha256}=candidate;
    if(!safeContentPath(path) || checked.has(path))continue;
    checked.add(path);
    try{
      await store.checkpoint();
      const actual=await store.inspect(path,maxBytes);
      if(actual.hash!==sha256 || hash && actual.hash!==hash)continue;
      if(!hash && file.size!=null && actual.blob.size!==Number(file.size))continue;
      return {status:'saved',source:'existing-local',size:actual.blob.size,sha256:actual.hash,path,duplicate:true,refresh:false};
    }catch(e){
      if(!['NotFoundError','TypeMismatchError'].includes(e.name) && e.code!=='INVALID_LOCAL_FILE')throw e;
    }
  }
  return null;
}

export async function validateSavedCopy(asset,prior,store,quarantine){
  if(!safeContentPath(prior?.path))return null;
  const maxBytes=isArchiveName(prior.name || asset.name)?ARCHIVE_FILE_LIMIT:ATTACHMENT_MAX_BYTES;
  const expected=validHash(asset.remoteSha256),previous=validHash(prior.sha256);
  if(!expected && !previous && !(prior.id && prior.id===asset.id))return null;
  if(prior.id && asset.id && prior.id!==asset.id && !expected)return null;
  try{
    const {blob,hash}=await store.inspect(prior.path,maxBytes);
    if(previous && hash!==previous || expected && hash!==expected)return null;
    if(asset.size && blob.size!==Number(asset.size) && !expected &&
       !(previous && Number(prior.chatReportedSize)===Number(asset.size)))return null;
    return {...prior,name:asset.name,id:asset.id,status:'saved',source:'existing-local',batchPending:false,
      localPending:false,imageExcluded:false,error:undefined,autoRetry:false,size:blob.size,sha256:hash,validatedAt:Date.now()};
  }catch(e){
    if(e.code==='INVALID_LOCAL_FILE' && e.envelope && quarantine)await quarantine(prior.path,e.envelope);
    if(!['NotFoundError','TypeMismatchError'].includes(e.name) && e.code!=='INVALID_LOCAL_FILE')throw e;
    return null;
  }
}

// All automatic Library paths go through this resolver before pacing or
// contacting ChatGPT. Local search can yield without spending an attempt.
export async function resolveLibraryFile(file,options,store,catalog,search){
  const limit=downloadLimit(file,options);
  if(file.size!=null && file.size>limit)return {status:'manual',sizeLimited:true,autoRetry:false,error:'Above this file’s automatic-download limit.'};
  if(options.downloadImages===false && isImage(file))return {status:'manual',imageExcluded:true,error:null};
  const saved=await findExistingFile(file,store,catalog,limit);
  if(saved)return saved;
  if(file.refresh && !validHash(file.remoteSha256))return null;
  const local=await search(file);
  if(local)return local;
  if(file.sourceKind==='chat' && !file.id && !file.fileId && !file.libraryId){
    return {status:'manual',autoRetry:false,error:'No standalone file ID. Check the original message for an embedded item or direct link.'};
  }
  return null;
}
