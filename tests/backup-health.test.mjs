import test from 'node:test';
import assert from 'node:assert/strict';
import {runBackupAudit} from '../ChatGPT-Exporter-English-Edge/backup-audit.mjs';
import {contentHash} from '../ChatGPT-Exporter-English-Edge/file-intelligence.mjs';

const chat='conversation-index.json',library='attachments/library-index.json';
const scope='sample-account',id='sample-conversation',json='json/sample.json',path='attachments/file.bin';
const putJSON=data=>new File([JSON.stringify(data,null,2)],'index.json',{lastModified:1});
const transcripts=entries=>putJSON({schema:'chatgpt-conversation-index/v1',scope,entries});
const files=entries=>putJSON({schema:'chatgpt-library-index/v1',scope_key:scope,entries});
const saved={status:'saved',id,json,markdown:'markdown/sample.md'};

function reader(data){
  const opened=[];
  function directory(prefix){
    return {
      async getDirectoryHandle(name,options){
        assert.equal(options,undefined);
        assert.ok(name && !/[\\/:]/.test(name) && name!=='..');
        return directory(prefix+name+'/');
      },
      async getFileHandle(name,options){
        assert.equal(options,undefined);
        const key=prefix+name;
        opened.push(key);
        if(!data[key])throw new DOMException('Gone','NotFoundError');
        return {getFile:async()=>data[key]};
      }
    };
  }
  return {root:directory(''),opened};
}

test('quick audit avoids content reads, full audit verifies canonical JSON and hashes one copy for linked references',async()=>{
  const body={id,mapping:{node:{message:{text:'sensitive sample'}}}};
  const content_hash=await contentHash(new Blob([JSON.stringify(body)]));
  const f=new File(['abcd'],'file.bin'),sha256=await contentHash(f);
  const row={path,status:'saved',size:4,sha256};
  const data={
    [chat]:transcripts([{...saved,content_hash,attachments:[row]},{...saved,id:'older-chat',status:'failed'},
      {...saved,id:'retired-chat',status:'viewer-deleted'}]),
    [library]:files([row,{...row,id:'alias'},{...row,sha256:null}]),
    [json]:putJSON(body),[saved.markdown]:new Blob(['# Sample']),[path]:f
  };
  const {root,opened}=reader(data);
  const quick=await runBackupAudit(root,scope);
  assert.equal(quick.files.hashed,0);
  assert.equal(quick.chats.verified,0);
  assert.equal(quick.chats.retired,1);
  assert.equal(quick.chats.olderCopies,1);
  assert.equal(quick.files.noHash,1);
  const steps=[];
  const full=await runBackupAudit(root,scope,{deep:true,onProgress:p=>steps.push(p)});
  assert.equal(steps.at(-1).completed,steps.at(-1).total);
  assert.equal(full.chats.verified,1);
  assert.equal(full.files.hashed,1);
  assert.equal(full.files.verifiedReferences,2);
  assert.equal(full.files.verifiedPaths,1);
  assert.equal(opened.filter(x=>x===path).length,2);
  assert.deepEqual(full.issues,[]);
  assert.equal(full.changed,false);
  assert.doesNotMatch(JSON.stringify(full),/sensitive sample/);
  data[path]=new File(['wxyz'],'file.bin');
  data[json]=putJSON({...body,mapping:{}});
  const repeat=await runBackupAudit(root,scope,{deep:true});
  assert.equal(repeat.files.mismatched,1);
  assert.equal(repeat.chats.mismatched,1);
});

test('audit surfaces missing, wrong-sized, conflicting and unsafe rows without following any external path',async()=>{
  const f=new File(['abcd'],'file.bin'),sha256=await contentHash(f);
  const row={path,status:'saved',size:4,sha256};
  const {root,opened}=reader({
    [chat]:transcripts([saved,{...saved,id:'wrong-chat',json:'json/wrong.json'},
      {...saved,id:'unsafe-chat',json:'json/../outside.json'}]),
    'json/wrong.json':putJSON({id,mapping:{}}),
    [library]:files([row,{...row,size:1,sha256:'f'.repeat(64)},{...row,path:'attachments/missing'},
      {...row,path:'attachments/../secret'},{...row,path:'attachments/c:/file'},{...row,path:'attachments/empty'},
      {...row,path:'attachments/service'},{...row,path:null,expected_path:path},{status:'manual'},{parked:true}]),
    [path]:f,'attachments/empty':new File([],'x'),
    'attachments/service':putJSON({status:'error',error_code:'missing'})
  });
  const check=await runBackupAudit(root,scope,{deep:true});
  assert.equal(check.chats.invalid,2);
  assert.equal(check.chats.missing,1);
  assert.equal(check.chats.missingMarkdown,1);
  assert.equal(check.files.wrongSize,1);
  assert.equal(check.files.missing,1);
  assert.equal(check.files.invalid,5);
  assert.equal(check.files.verifiedReferences,1);
  assert.equal(check.files.verifiedPaths,0);
  assert.equal(check.files.mismatched,1);
  assert.equal(check.files.manual,1);
  assert.equal(check.files.parked,1);
  assert.ok(opened.every(p=>!p.includes('..') && !p.includes(':')));
});

test('audit respects scope and permission, handles empty catalogs, cancellation and concurrent replacement',async()=>{
  await assert.rejects(runBackupAudit(reader({}).root,scope),/No saved indexes/);
  const data={[chat]:transcripts([]),[library]:files([])};
  const {root}=reader(data);
  assert.equal((await runBackupAudit(root,scope)).files.paths,0);
  await assert.rejects(runBackupAudit(root,'another'),/another account/);
  const error=new DOMException('Access expired','NotAllowedError');
  await assert.rejects(runBackupAudit({getFileHandle:async()=>{throw error;}},scope),{name:'NotAllowedError'});
  const stop=new AbortController();
  await assert.rejects(runBackupAudit(root,scope,{signal:stop.signal,onProgress:()=>stop.abort()}),{name:'AbortError'});
  const result=await runBackupAudit(root,scope,{onProgress:()=>{data[chat]=transcripts([saved]);}});
  assert.equal(result.changed,true);
  data[chat]=new Blob(['{']);
  await assert.rejects(runBackupAudit(root,scope),/invalid JSON/);
});
