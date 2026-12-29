import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {ViewerHandoffWriter} from '../ChatGPT-Exporter-English-Edge/viewer-handoff.mjs';
import {handoffFromIndexes,viewerHandoff} from '../ChatGPT-Exporter-English-Edge/interop.mjs';
import {newJob} from '../ChatGPT-Exporter-English-Edge/core.mjs';
import {Engine} from '../ChatGPT-Exporter-English-Edge/engine.mjs';
import {localStorageError} from '../ChatGPT-Exporter-English-Edge/local-io.mjs';

const job={scope:{key:'one'}},root={};
async function settled(writer){
  for(let i=0;i<200 && writer.busy;i++)await wait(5);
  assert.equal(writer.busy,false,'unexpected repeated Viewer work');
}

test('one slow write leaves the backup free and coalesces newer input at idle',async()=>{
  let release,started,revision=0;
  const pending=new Promise(resolve=>{release=resolve;});
  const writing=new Promise(resolve=>{started=resolve;});
  const attempts=[],commits=[];
  const writer=new ViewerHandoffWriter({now:()=>0,prepare:()=>revision,changed:()=>{},
    async write(name,data,folder,current){
      attempts.push(data);
      if(data===1){started();await pending;}
      if(!current())return false;
      commits.push({name,data,folder});
    }
  });
  revision=1;
  assert.equal(writer.request(job,root),undefined);
  await writing;
  while(revision<100){revision++;writer.request(job,root);}
  writer.idle();
  assert.deepEqual(attempts,[1]);
  release();
  await settled(writer);
  assert.deepEqual(attempts,[1,100]);
  assert.deepEqual(commits,[{name:'viewer-handoff.json',data:100,folder:root}]);
});

test('quota failure does not retry on foreground events, and idle recovery clears the warning',async()=>{
  const changes=[];
  let now=0,attempts=0;
  const writer=new ViewerHandoffWriter({now:()=>now,prepare:()=>new Blob(),
    changed:target=>changes.push(target.error?.name || 'fresh'),
    write(){if(++attempts===1)throw new DOMException('Quota','QuotaExceededError');}
  });
  writer.request(job,root);
  await settled(writer);
  for(let i=0;i<100;i++){now+=60000;writer.request(job,root);}
  assert.equal(writer.busy,false);
  assert.equal(attempts,1);
  writer.idle();writer.idle();
  await settled(writer);
  assert.deepEqual(changes,['QuotaExceededError','fresh']);
  assert.equal(attempts,2);
  now+=59999;
  writer.request(job,root);
  assert.equal(writer.busy,false);
  now++;
  writer.request(job,root);
  await settled(writer);
  assert.equal(attempts,3);
});

test('a folder switch during preparation cannot commit or report against the new account',async()=>{
  let started,release;
  const preparing=new Promise(resolve=>{started=resolve;});
  const load=new Promise(resolve=>{release=resolve;});
  const other={},committed=[],messages=[];
  const writer=new ViewerHandoffWriter({
    async prepare({scope}){if(scope==='one'){started();await load;}return scope;},
    changed:t=>messages.push(t.scope),write:(name,scope,folder)=>committed.push([scope,folder])
  });
  writer.request(job,root);
  await preparing;
  writer.reset();
  writer.request({scope:{key:'two'}},other);
  release();
  await settled(writer);
  assert.deepEqual(committed,[['two',other]]);
  assert.deepEqual(messages,[]);
});

test('reopen skips missing, unauthorized and current metadata without prompting or creating files',async()=>{
  const errors=[],writes=[];
  const writer=new ViewerHandoffWriter({write:name=>writes.push(name),changed:t=>errors.push(t.error)});
  const existing={
    getDirectoryHandle:async()=>existing,
    getFileHandle:async name=>({getFile:async()=>({size:1,lastModified:name==='viewer-handoff.json'?2:1})})
  };
  for(const folder of [{queryPermission:async()=>'prompt'},
    {getFileHandle:async()=>{throw new DOMException('missing','NotFoundError');}},existing]){
    writer.request(job,folder,{checkOnly:true,idle:true});
    await settled(writer);
  }
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
});

test('the Viewer reads the existing schema including retained rows with no native file ID',()=>{
  const index={scope:'one',version:'2.4.27',schema:'chatgpt-conversation-index/v1',total:1,
    entries:[{id:'a',json:'json/a.json',markdown:'markdown/a.md',attachments:[{name:'one.bin'}]}]};
  const files={schema:'chatgpt-library-index/v1',scope_key:'one',
    entries:[{id:null,name:'one.bin',expected_path:'attachments/one.bin'},{id:'f',name:'two.zip'}]};
  const snapshot=handoffFromIndexes(index,files,'one');
  assert.deepEqual(snapshot,viewerHandoff({version:index.version},index,files));
  assert.equal(snapshot.library.length,2);
  assert.equal(handoffFromIndexes({...index,total:0,entries:[]},{...files,entries:[]},'one').entries.length,0);
  for(const [a,b] of [[index,{...files,scope_key:'two'}],[{...index,scope:'two'},files],
    [{...index,total:2},files],[{...index,entries:[{id:'a'}]},files],[index,{...files,entries:[null]}]]){
    assert.throws(()=>handoffFromIndexes(a,b,'one'),/selected backup|incomplete/);
  }
});

test('discovery and recent chat checks propagate local storage errors even with page-like messages',async()=>{
  const state=newJob({key:'one'},{passive:true});
  const fault=localStorageError(new DOMException('Page quota','QuotaExceededError'),'backup write','conversation-index.json');
  const engine=new Engine(state,{save:async()=>{},index:async()=>{throw fault;}});
  engine.request=async()=>({items:[],total:0});
  await assert.rejects(engine.discover(state.sources[0]),e=>e===fault);
  engine.io.save=async()=>{throw fault;};
  await assert.rejects(engine.checkRecentChats(),e=>e===fault);
  assert.notEqual(state.schedule.checkState,'deferred');
});
