import {missingLocalFile} from './local-io.mjs';

// Pass File snapshots to the worker so large JSON objects stay off the dashboard.
async function prepareSnapshot({root,scope},checkOnly) {
  if(checkOnly && root.queryPermission && await root.queryPermission({mode:'readwrite'})!=='granted')return null;
  const getFile=async (dir,name)=>(await dir.getFileHandle(name)).getFile();
  let conversations,library;
  try {
    conversations=await getFile(root,'conversation-index.json');
    library=await getFile(await root.getDirectoryHandle('attachments'),'library-index.json');
  } catch(error) {
    // A new or legacy folder may not have a pair of committed indexes yet.
    if(checkOnly && missingLocalFile(error))return null;
    throw error;
  }
  if(checkOnly){
    try {
      const previous=await getFile(root,'viewer-handoff.json');
      if(previous.size && previous.lastModified>=Math.max(conversations.lastModified,library.lastModified))return null;
    } catch(error) {
      if(!missingLocalFile(error))throw error;
    }
  }
  const worker=new Worker(new URL('./viewer-snapshot-worker.mjs',import.meta.url),{type:'module'});
  let timeout;
  try {
    return await new Promise((resolve,reject)=>{
      timeout=setTimeout(()=>reject(Error('Viewer snapshot preparation timed out.')),90000);
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.blob);
      worker.onerror=event=>reject(Error(event.message || 'Viewer snapshot worker failed.'));
      worker.onmessageerror=()=>reject(Error('Could not receive the Viewer snapshot.'));
      worker.postMessage({conversations,library,scope});
    });
  } finally {
    clearTimeout(timeout);
    worker.terminate();
  }
}

// One active write and one replaceable request. A failure never schedules itself.
export class ViewerHandoffWriter {
  constructor({write,changed,prepare=prepareSnapshot,now=Date.now}){
    this.write=write;
    this.changed=changed;
    this.prepare=prepare;
    this.now=now;
    this.target=null;
    this.busy=false;
  }

  reset(){
    this.target=null;
  }

  request(job,root,{idle=false,checkOnly=false}={}){
    if(!job?.scope?.key || !root)return;
    if(this.target?.job!==job || this.target.root!==root){
      this.target={job,root,scope:job.scope.key,lastStart:-Infinity,error:null,pending:null};
    }
    const target=this.target;
    const pending=target.pending;
    target.pending={
      idle:idle || !!pending?.idle,
      checkOnly:checkOnly && !target.error && (!pending || pending.checkOnly)
    };
    this.schedule();
  }

  idle(){
    const target=this.target;
    if(!target?.pending)return;
    target.pending.idle=true;
    this.schedule();
  }

  schedule(){
    const target=this.target;
    if(this.busy || !target?.pending)return;
    if(!target.pending.idle && (target.error || this.now()-target.lastStart<60000))return;
    this.busy=true;
    // Return to the backup before opening files or starting the worker.
    setTimeout(()=>void this.flush(target),0);
  }

  async flush(target){
    try {
      if(target!==this.target)return;
      const {checkOnly}=target.pending;
      target.pending=null;
      const blob=await this.prepare(target,checkOnly);
      if(target!==this.target || !blob)return;
      target.lastStart=this.now();
      // A newer index can finish while this stream is open. Do not let its
      // predecessor acquire a newer modification time by closing last.
      const current=()=>target===this.target && !target.pending;
      if(!current())return;
      const committed=await this.write('viewer-handoff.json',blob,target.root,current);
      if(committed===false)return;
      if(target===this.target && target.error){
        target.error=null;
        this.changed(target);
      }
    } catch(error) {
      if(target!==this.target)return;
      target.error=error;
      // Consume any requests that arrived during a failed attempt. Only a
      // later idle transition or an explicit refresh can retry this snapshot.
      target.pending={idle:false,checkOnly:false};
      this.changed(target);
    } finally {
      this.busy=false;
      this.schedule();
    }
  }
}
