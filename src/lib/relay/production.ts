import { RELAY_PROMPT_LIMIT } from './client.ts';
export type SceneState = 'draft' | 'submitting' | 'queued' | 'running' | 'review' | 'approved' | 'failed' | 'unknown';
export type Scene = {id:string; title:string; prompt:string; dialogue:string; notes:string; state:SceneState; modelId?:string; jobId?:string; remoteUrl?:string; assetId?:string; error?:string; media?:{width:number;height:number;duration:number};};
export type Reference = {id:string; name:string; kind:'image'|'audio'; description:string};
export type Production = {version:1; title:string; continuity:string; scenes:Scene[]; references:Reference[]};
export function newScene(n:number):Scene {
  return {id:crypto.randomUUID(),title:'Scene '+n,prompt:'',dialogue:'',notes:'',state:'draft'};
}
export function newProduction(title:string):Production {
  return {version:1,title,continuity:'',scenes:Array.from({length:8},(_,i)=>newScene(i+1)),references:[]};
}
export function canGenerate(scenes:Scene[], index:number) {
  const scene= scenes[index];
  return !!scene && ['draft','failed'].includes(scene.state) && scenes.slice(0,index).every(s=>s.state==='approved');
}
// Exact scene direction, dialogue, sound notes and the character bible are
// never cut to satisfy the provider limit. Supplementary references are added
// only when their complete description fits.
export function prepareScenePrompt(production:Production, scene:Scene) {
  const core = [
    'Create a cinematic vertical video. Target exactly 15 seconds, 720 × 1280 pixels (9:16). Natural realistic acting. Clean sound, no music over dialogue, no captions unless requested.',
    production.continuity.trim() && 'Continuity and character descriptions:\n'+production.continuity.trim(),
    'Scene direction:\n'+scene.prompt,
    scene.dialogue.trim() && 'Preserve this dialogue verbatim, respecting speaker assignments and timing:\n'+scene.dialogue,
    scene.notes.trim() && 'Continuity and sound notes:\n'+scene.notes,
  ].filter(Boolean).join('\n\n');
  const descriptions=production.references.filter(r=>r.description.trim());
  let prompt=core, included=0;
  for(const r of descriptions){
    const line=(included===0?'\n\nAdditional reference descriptions:\n':'\n')+r.description.trim();
    if(prompt.length+line.length<=RELAY_PROMPT_LIMIT){prompt+=line;included++;}
  }
  return {prompt, length:prompt.length, omitted:descriptions.length-included, valid:prompt.length<=RELAY_PROMPT_LIMIT};
}
export function buildScenePrompt(production:Production, scene:Scene) {
  const result=prepareScenePrompt(production,scene);
  if(!result.valid)throw new Error('The scene direction, dialogue and continuity exceed Relay.fast’s 2,500-character limit. Shorten the direction or continuity; dialogue has not been truncated. No request was sent.');
  return result.prompt;
}
const openDb = () => new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open('moyin-production-v1',1);
  req.onupgradeneeded=()=>{req.result.createObjectStore('assets');req.result.createObjectStore('productions');};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});
async function dbAction<T>(store:string,mode:IDBTransactionMode,fn:(obj:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await openDb();
  try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction(store,mode);const req=fn(tx.objectStore(store));tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}
}
export const readProduction=(id:string)=>dbAction<Production|undefined>('productions','readonly',s=>s.get(id));
export const saveProduction=(id:string,value:Production)=>dbAction('productions','readwrite',s=>s.put(value,id));
export const putAsset=(id:string,blob:Blob)=>dbAction('assets','readwrite',s=>s.put(blob,id));
export const getAsset=(id:string)=>dbAction<Blob|undefined>('assets','readonly',s=>s.get(id));
export const deleteAsset=(id:string)=>dbAction('assets','readwrite',s=>s.delete(id));

// Commit the project and all its imported media together, so a failed import
// cannot leave a half-restored production.
export async function storeImportedProduction(id:string,production:Production,assets:Map<string,Blob>):Promise<void>{
  const db=await openDb();
  try{
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(['productions','assets'],'readwrite');
      const store=tx.objectStore('assets');
      tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
      for(const [key,blob] of assets)store.put(blob,key);
      tx.objectStore('productions').put(production,id);
    });
  }finally{db.close();}
}
