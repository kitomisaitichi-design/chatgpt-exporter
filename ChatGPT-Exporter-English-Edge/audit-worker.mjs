import {runBackupAudit} from './backup-audit.mjs';

self.onmessage=async ({data:{root,scope,deep}})=>{
  try{
    const result=await runBackupAudit(root,scope,{deep,onProgress:progress=>self.postMessage({progress})});
    self.postMessage({result});
  }catch(error){
    const permission=['NotAllowedError','SecurityError'].includes(error.name);
    const message=permission?'Read access expired. Choose the backup folder again.':
      error.name==='Error'?error.message:'Could not finish reading the backup. Check the folder and try again.';
    self.postMessage({error:message});
  }
};
