import {queueSummary} from './queue-summary.mjs';

const n=x=>Number(x || 0).toLocaleString();
const count=(x,one,many=one+'s')=>n(x)+' '+(x===1?one:many);
const when=at=>new Date(at).toLocaleTimeString();

export class BackupHealth {
  constructor(document){
    this.$=id=>document.getElementById(id);
    this.$('queue-details').addEventListener('toggle',()=>this.showQueues(true));
    this.$('audit-start').addEventListener('click',()=>this.start());
    this.$('audit-depth').addEventListener('change',()=>this.controls());
    this.$('audit-cancel').addEventListener('click',()=>this.stop('Check cancelled. No files were changed.'));
    this.$('audit-export').addEventListener('click',()=>this.download(document));
    window.addEventListener('pagehide',()=>{if(this.busy)this.stop('Check cancelled.');});
  }
  update(state){
    const changed=this.scope!==state.scope || this.folder!==state.folder || this.job!==state.job;
    Object.assign(this,state);
    if(changed){
      this.stop('');
      this.result=null;this.$('audit-result').hidden=true;
      this.$('audit-issues').replaceChildren();
    }
    if(this.busy && this.blocked)this.stop('Backup activity resumed. You can run the check again when it stops.');
    this.controls();this.showQueues(changed);
  }
  get busy(){return !!this.worker;}
  get blocked(){return this.active && this.$('audit-depth').value==='full';}
  controls(){
    const disabled=!this.scope || !this.folder;
    this.$('audit-start').disabled=!!(disabled || this.busy || this.blocked);
    this.$('audit-depth').disabled=this.busy;
    this.$('audit-cancel').hidden=!this.busy;
    this.$('audit-progress').hidden=!this.busy;
    if(!this.busy){
      const text=disabled?'Choose a backup folder to begin.':this.blocked?
        'Full checks are available after Stop. Quick checks can run during backup.':
        this.message || 'Ready to check the selected backup.';
      if(this.$('audit-status').textContent!==text)this.$('audit-status').textContent=text;
    }
  }
  showQueues(force){
    if(!this.$('queue-details').open)return;
    const now=Date.now(),v=this.verification;
    const status=v?n(v.checked)+' of '+n(v.paths.length)+' local paths checked · '+n(v.remaining)+' left · '+n(v.repair)+' references flagged.':'Local path validation has not run this session.';
    this.$('queue-verify').textContent=status;
    if(!force && this.last && now-this.last<3000)return;
    this.last=now;
    const q=queueSummary(this.job,now);
    this.$('queue-chats').textContent=n(q.chats);
    this.$('queue-passes').textContent=n(q.passes);
    this.$('queue-files').textContent=n(q.ready);
    this.$('queue-wait').textContent=n(q.waiting+q.chatWaits);
    this.$('queue-blocked').textContent=n(q.local)+' in local search · '+n(q.parked)+' parked · '+n(q.shared)+' blocked by a linked retry limit · '+
      n(q.manual)+' manual · '+n(q.excluded)+' images excluded · '+n(q.disabled)+' switched off. The Library groups linked references into rows.';
    const scheduler=this.job?.workScheduler,wait=Math.max(this.job?.pace?.until || 0,this.job?.pace?.next || 0,this.job?.awareness?.waitUntil || 0);
    this.$('queue-next').textContent=[
      this.held?'Held in place':this.job?.status==='paused'?'Stopped':null,
      count(q.discovery,'discovery route')+' ready',
      q.next?'next retry '+when(q.next):null,
      wait>now?'network window '+when(wait):null,
      scheduler?.lastCompletedAt?'last completed work '+when(scheduler.lastCompletedAt):null
    ].filter(Boolean).join(' · ');
  }
  stop(message){
    this.worker?.terminate();this.worker=null;this.message=message;this.controls();
  }
  async start(){
    if(this.busy || this.$('audit-start').disabled || !this.folder || !this.scope)return;
    const deep=this.$('audit-depth').value==='full',folder=this.folder,scope=this.scope;
    this.$('audit-progress').value=0;this.$('audit-progress').max=1;
    this.result=null;this.$('audit-result').hidden=true;this.$('audit-issues').replaceChildren();
    this.$('audit-status').textContent='Reading saved indexes…';
    let worker;
    try{
      worker=this.worker=new Worker(new URL('./audit-worker.mjs',import.meta.url),{type:'module'});
      this.controls();
      worker.onmessage=({data})=>{
        if(this.worker!==worker)return;
        if(data.error){this.stop(data.error);return;}
        if(data.progress){
          const {stage,completed,total,at}=data.progress;
          this.$('audit-progress').max=Math.max(1,total);
          this.$('audit-progress').value=completed;
          this.$('audit-status').textContent=stage+' · '+n(completed)+' of '+n(total)+' checked · last progress '+when(at);
          return;
        }
        this.result=data.result;this.renderResult();
        this.stop((deep?'Full':'Quick')+' check finished at '+when(this.result.finished)+
          (this.result.changed?' · Indexes changed during this check. Run it again when idle.':''));
      };
      worker.onerror=()=>{if(this.worker===worker)this.stop('The check could not finish. Reload the dashboard and try again.');};
      const mode={mode:'read'};
      let grant=await folder.queryPermission(mode);
      if(grant==='prompt' && this.worker===worker)grant=await folder.requestPermission(mode);
      if(this.worker!==worker)return;
      if(grant!=='granted'){this.stop('Read access needed. Choose the backup folder again.');return;}
      worker.postMessage({root:folder,scope,deep});
    }catch{
      if(!worker || this.worker===worker)this.stop('Could not open this backup. Check read access and try again.');
    }
  }
  renderResult(){
    const {chats:c,files:f,issues,indexes,mode}=this.result,full=mode==='full';
    this.$('audit-result').hidden=false;
    this.$('audit-chats').textContent=indexes.chats?n(c.present)+' / '+n(c.saved)+' JSON present':'No chat index';
    this.$('audit-chat-info').textContent=indexes.chats?[
      full?count(c.verified,'hash','hashes')+' matched':null,
      n(c.missing)+' missing',c.noHash?n(c.noHash)+' without a recorded hash':null,
      c.failed?n(c.failed)+' failed updates or reads':null,
      c.olderCopies?count(c.olderCopies,'older copy','older copies'):null,c.retired?n(c.retired)+' retired':null
    ].filter(Boolean).join(' · '):'No conversations checked.';
    this.$('audit-files').textContent=n(f.present)+' / '+n(f.paths)+' paths present';
    this.$('audit-file-info').textContent=[
      indexes.library?count(f.saved,'saved Library reference'):'No Library index',
      f.otherAttachments?count(f.otherAttachments,'attachment-only path'):null,
      full?count(f.verifiedPaths,'path')+' matched by SHA-256':null,
      full && indexes.library?count(f.verifiedReferences,'Library reference')+' matched':null,
      f.noHash?count(f.noHash,'Library reference')+' without a recorded hash':null
    ].filter(Boolean).join(' · ');
    this.$('audit-findings').textContent=(issues.length?count(issues.length,'finding')+(issues.length>8?' · showing the first eight':''):'No discrepancies found in the checks performed.')+
      (full?'':' Quick checks do not verify hashes or read transcript text.');
    const list=this.$('audit-issues');list.replaceChildren();
    for(const item of issues.slice(0,8)){
      const li=list.ownerDocument.createElement('li');
      li.textContent=item.reason+(item.path?' · '+item.path:'');
      list.append(li);
    }
  }
  download(document){
    if(!this.result)return;
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([JSON.stringify(this.result,null,2)],{type:'application/json'}));
    a.download='backup-audit-'+this.result.finished+'.json';a.href=url;
    a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
}
