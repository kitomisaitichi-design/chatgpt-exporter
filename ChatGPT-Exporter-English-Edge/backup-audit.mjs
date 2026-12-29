import {validId,conversationValid,attachmentError} from './core.mjs';
import {contentHash,validHash,safeContentPath} from './file-intelligence.mjs';
import {ARCHIVE_FILE_LIMIT} from './archive-downloads.mjs';

const MAX_JSON=64*1024*1024;
const missing=e=>['NotFoundError','TypeMismatchError'].includes(e.name);
const safe=(path,folder,suffix)=>typeof path==='string' && path.startsWith(folder+'/') &&
  path.endsWith(suffix) && !/[\\:\u0000-\u001f]/.test(path) && path.split('/').every(p=>p && p!=='.' && p!=='..');

async function open(root,path){
  const parts=path.split('/');
  let dir=root;
  for(const name of parts.slice(0,-1))dir=await dir.getDirectoryHandle(name);
  return (await dir.getFileHandle(parts.at(-1))).getFile();
}

async function catalog(root,path,schema,key,scope){
  let file;
  try{file=await open(root,path);}catch(e){if(missing(e))return null;throw e;}
  if(file.size>MAX_JSON)throw Error('An index exceeds the 64 MiB audit limit.');
  let data;
  try{data=JSON.parse(await file.text());}catch(e){if(e instanceof SyntaxError)throw Error('An index contains invalid JSON.');throw e;}
  if(!scope || data?.schema!==schema || data[key]!==scope || !Array.isArray(data.entries) ||
     data.total!=null && data.total!==data.entries.length){
    throw Error('The indexes are incomplete or belong to another account. Check the selected backup.');
  }
  return {path,size:file.size,modified:file.lastModified,rows:data.entries};
}

// Only the two exported indexes and their managed relative paths are read.
// No database, network, queue mutation, cleanup or write handle is involved.
export async function runBackupAudit(root,scope,{deep=false,onProgress=()=>{},signal}={}){
  const started=Date.now();
  const check=()=>signal?.throwIfAborted();
  check();
  const conversations=await catalog(root,'conversation-index.json','chatgpt-conversation-index/v1','scope',scope);
  const library=await catalog(root,'attachments/library-index.json','chatgpt-library-index/v1','scope_key',scope);
  if(!conversations && !library)throw Error('No saved indexes here. Select an existing backup with a conversation or Library index.');
  const chats={indexed:conversations?.rows.length || 0,saved:0,present:0,verified:0,missing:0,invalid:0,
    mismatched:0,noHash:0,oversized:0,missingMarkdown:0,retired:0,failed:0,olderCopies:0,indexOnly:0};
  const files={indexed:library?.rows.length || 0,saved:0,paths:0,present:0,verifiedPaths:0,verifiedReferences:0,
    noHash:0,hashed:0,bytes:0,missing:0,invalid:0,wrongSize:0,mismatched:0,oversized:0,
    parked:0,manual:0,imagesOff:0,pending:0,otherAttachments:0};
  const issues=[],groups=new Map();
  const issue=(area,reason,path)=>issues.push({area,reason,...(path?{path}:{})});
  const attach=(f,origin)=>{
    if(f?.status!=='saved')return;
    if(!safeContentPath(f.path) || f.path.includes(':')){
      files.invalid++;issue(origin,'No safe saved file path');return;
    }
    let group=groups.get(f.path);
    if(!group)groups.set(f.path,group={library:[],attachments:[]});
    group[origin].push(f);
  };
  for(const f of library?.rows || []){
    if(f?.status==='saved'){files.saved++;attach(f,'library');}
    else if(f?.parked)files.parked++;
    else if(f?.image_excluded)files.imagesOff++;
    else if(f?.status==='manual')files.manual++;
    else if(['pending','deferred'].includes(f?.status))files.pending++;
  }
  for(const c of conversations?.rows || []){
    if(c?.status==='viewer-deleted' || c?.deletion_verified && c?.remote_deleted_at)continue;
    if(Array.isArray(c?.attachments))for(const f of c.attachments)attach(f,'attachments');
  }
  files.paths=groups.size;
  files.otherAttachments=[...groups.values()].filter(g=>!g.library.length).length;
  const total=chats.indexed+files.paths;
  let completed=0,lastProgress=0;
  function progress(stage,force=false){
    check();
    const now=Date.now();
    if(force || now-lastProgress>=150){
      lastProgress=now;onProgress({stage,completed,total,bytes:files.bytes,at:now});
    }
  }
  progress('Chats',true);
  for(const c of conversations?.rows || []){
    progress('Chats');completed++;
    if(c?.status==='viewer-deleted' || c?.deletion_verified && c?.remote_deleted_at){chats.retired++;continue;}
    const saved=c?.status==='saved';
    if(saved)chats.saved++;
    else if(c?.status==='failed')chats.failed++;
    else chats.indexOnly++;
    if(!validId(c?.id) || !safe(c.json,'json','.json')){
      if(saved){chats.invalid++;issue('chats','No valid transcript path or conversation ID');}
      continue;
    }
    let blob;
    try{blob=await open(root,c.json);}catch(e){
      if(!missing(e))throw e;
      if(saved){chats.missing++;issue('chats','Missing saved JSON',c.json);}
      continue;
    }
    if(!blob.size){chats.invalid++;issue('chats','Empty JSON',c.json);continue;}
    if(!saved){chats.olderCopies++;continue;}
    chats.present++;
    if(c.markdown){
      let found=false;
      if(safe(c.markdown,'markdown','.md')){
        try{found=!!(await open(root,c.markdown)).size;}catch(e){if(!missing(e))throw e;}
      }
      if(!found){chats.missingMarkdown++;issue('chats','Missing or empty Markdown',safe(c.markdown,'markdown','.md')?c.markdown:null);}
    }
    const expected=validHash(c.content_hash);
    if(!expected)chats.noHash++;
    if(!deep)continue;
    if(blob.size>MAX_JSON){chats.oversized++;issue('chats','Over the 64 MiB check limit',c.json);continue;}
    let data;
    try{data=JSON.parse(await blob.text());}catch(e){if(!(e instanceof SyntaxError))throw e;}
    if(!conversationValid(data,c.id)){chats.invalid++;issue('chats','Invalid JSON or wrong conversation',c.json);continue;}
    if(!expected)continue;
    // Exporter hashes the parsed data before formatting the saved JSON.
    if(await contentHash(new Blob([JSON.stringify(data)]))===expected)chats.verified++;
    else{chats.mismatched++;issue('chats','Transcript SHA-256 differs',c.json);}
  }
  progress('Files',true);
  for(const [path,group] of groups){
    progress('Files');completed++;
    const refs=[...group.library,...group.attachments];
    const hashes=new Set(refs.map(f=>validHash(f.sha256)).filter(Boolean));
    files.noHash+=group.library.filter(f=>!validHash(f.sha256)).length;
    let blob;
    try{blob=await open(root,path);}catch(e){
      if(!missing(e))throw e;
      files.missing++;issue('files','Missing saved file',path);continue;
    }
    if(!blob.size || deep && attachmentError(await blob.slice(0,8192).text())){
      files.invalid++;issue('files','Empty file or service error',path);continue;
    }
    files.present++;files.bytes+=blob.size;
    if(refs.some(f=>f.size!=null && Number(f.size)!==blob.size)){
      files.wrongSize++;issue('files','Recorded size differs',path);
    }
    if(!deep || !hashes.size)continue;
    if(blob.size>ARCHIVE_FILE_LIMIT){files.oversized++;issue('files','Over the 125 MB check limit',path);continue;}
    const actual=await contentHash(blob);
    files.hashed++;
    files.verifiedReferences+=group.library.filter(f=>validHash(f.sha256)===actual).length;
    if(hashes.size===1 && hashes.has(actual))files.verifiedPaths++;
    else{files.mismatched++;issue('files','File SHA-256 differs',path);}
  }
  let changed=false;
  for(const input of [conversations,library].filter(Boolean)){
    check();
    try{
      const file=await open(root,input.path);
      if(file.size!==input.size || file.lastModified!==input.modified)changed=true;
    }catch(e){if(!missing(e))throw e;changed=true;}
  }
  progress('Finished',true);
  return {mode:deep?'full':'quick',started,finished:Date.now(),changed,
    indexes:{chats:!!conversations,library:!!library},chats,files,issues};
}
