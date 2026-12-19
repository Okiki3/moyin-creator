export type SceneState = 'draft' | 'submitting' | 'queued' | 'running' | 'review' | 'approved' | 'failed' | 'unknown';
export type Scene = {id:string; title:string; prompt:string; dialogue:string; notes:string; state:SceneState; jobId?:string; remoteUrl?:string; assetId?:string; error?:string; media?:{width:number;height:number;duration:number};};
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
export function buildScenePrompt(production:Production, scene:Scene) {
  return [
    'Create a cinematic vertical video. Target duration exactly 15 seconds, 720 × 1280 pixels (9:16). Natural realistic acting. Clean dialogue, no background music over speech, no captions unless explicitly requested.',
    production.continuity && 'Continuity and character descriptions:\n'+production.continuity,
    ...production.references.map(r=>r.description ? r.name+': '+r.description : ''),
    'Scene direction:\n'+scene.prompt,
    scene.dialogue && 'Preserve this dialogue verbatim, respecting speaker assignments and timing:\n'+scene.dialogue,
    scene.notes && 'Additional continuity notes:\n'+scene.notes,
  ].filter(Boolean).join('\n\n');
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
