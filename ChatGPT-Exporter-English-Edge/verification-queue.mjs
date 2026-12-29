import {registerFileReference} from './file-links.mjs';
import {validHash} from './file-intelligence.mjs';

// One pass over saved paths per run. New files have already passed the
// transfer checks. Never share a successful verdict across mismatched hashes.
export class VerificationQueue {
  constructor(lookup){
    this.paths=[];
    for(const [path,refs] of lookup.byPath){
      if([...refs].some(f=>f.status==='saved' && !f.refresh))this.paths.push(path);
    }
    this.cursor=0;
    this.checked=0;
    this.repair=0;
  }
  get remaining(){return this.paths.length-this.cursor;}
  async turn(job,lookup,verify,checkpoint){
    const path=this.paths[this.cursor++];
    if(!path)return 0;
    const group=[...(lookup.byPath.get(path) || [])].filter(f=>f.path===path && f.status==='saved' && !f.refresh);
    if(!group.length)return 0;
    await checkpoint();
    const sample={...group[0]};
    const ok=await verify(sample);
    await checkpoint();
    this.checked++;
    const conflicting=group.some(f=>[f.sha256,f.remoteSha256].some(value=>validHash(value) && validHash(value)!==sample.sha256));
    let repairs=0;
    for(const file of group){
      if(file.path!==path || file.status!=='saved' || file.refresh)continue;
      const expected=validHash(file.remoteSha256 || file.sha256);
      const matches=ok && !!validHash(sample.sha256) && (!conflicting || expected) && (!expected || sample.sha256===expected) &&
        (!validHash(file.sha256) || sample.sha256===validHash(file.sha256)) &&
        (!!expected || file.size==null || Number(file.size)===sample.size);
      if(matches){
        if(file.sha256===sample.sha256 && file.size===sample.size)continue;
        file.sha256=sample.sha256;file.size=sample.size;
      }else{
        file.status=file.historical?'unavailable':'pending';
        file.path=null;file.retryAt=0;
        repairs++;
      }
      registerFileReference(job,file);
    }
    this.repair+=repairs;
    return repairs;
  }
}
