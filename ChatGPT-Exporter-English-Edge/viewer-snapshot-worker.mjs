import {handoffFromIndexes} from './interop.mjs';

self.onmessage=async ({data:{conversations,library,scope}})=>{
  try {
    const index=JSON.parse(await conversations.text());
    const files=JSON.parse(await library.text());
    const snapshot=handoffFromIndexes(index,files,scope);
    const blob=new Blob([JSON.stringify(snapshot)],{type:'application/json'});
    self.postMessage({blob});
  } catch(error) {
    self.postMessage({error:error.message || String(error)});
  }
};
