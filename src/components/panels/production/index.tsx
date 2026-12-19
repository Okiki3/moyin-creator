import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Clapperboard, Download, Film, Loader2, Plus, RefreshCw, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useProjectStore } from '@/stores/project-store';
import { useAPIConfigStore } from '@/stores/api-config-store';
import { useMediaPanelStore } from '@/stores/media-panel-store';
import { parseApiKeys } from '@/lib/api-key-manager';
import { isRelayUrl, OMNI_MODEL, RELAY_PROMPT_LIMIT, RELAY_PRODUCTION_MODELS, relaySceneEstimate, checkRelayKey, submitRelayVideo, retrieveRelayVideo, getRelayVideoBlob, type RelayJob } from '@/lib/relay/client';
import { parseProductionArchive } from '@/lib/relay/archive';
import { storeImportedProduction, newProduction, newScene, canGenerate, prepareScenePrompt, buildScenePrompt, readProduction, saveProduction, putAsset, getAsset, deleteAsset, type Production, type Scene, type Reference } from '@/lib/relay/production';

const inputStyle='w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/60';
const card='rounded-xl border border-border bg-card p-4';
const statusText:Record<Scene['state'],string>={draft:'Draft',submitting:'Submitting',queued:'Queued',running:'Generating',review:'Needs review',approved:'Approved',failed:'Failed',unknown:'Check status'};
function download(url:string,name:string) { const a=document.createElement('a');a.href=url;a.download=name;a.rel='noopener';a.click(); }
function ReferenceAsset({item,onChange,onRemove}:{item:Reference;onChange:(description:string)=>void;onRemove:()=>void}) {
  const [url,setUrl]=useState('');
  useEffect(()=>{let active=true;let object='';getAsset(item.id).then(blob=>{if(active&&blob){object=URL.createObjectURL(blob);setUrl(object);}});return()=>{active=false;if(object)URL.revokeObjectURL(object);};},[item.id]);
  return <div className="grid gap-2 rounded-lg border border-border p-3">
    <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{item.name}</span><Button variant="ghost" size="icon" aria-label="Remove reference" onClick={onRemove}><X size={15}/></Button></div>
    {url&&(item.kind==='image'?<img src={url} alt={item.name} className="max-h-40 rounded object-contain"/>:<audio className="w-full" src={url} controls />)}
    <textarea className={inputStyle} rows={2} value={item.description} onChange={e=>onChange(e.target.value)} placeholder="Character, appearance or voice continuity notes" />
  </div>;
}
export function ProductionView(){
  const project=useProjectStore(s=>s.projects.find(p=>p.id===s.activeProjectId));
  const inProject=useMediaPanelStore(s=>s.inProject);
  const scope=inProject&&project?project.id:'standalone';
  return <ProductionEditor key={scope} scope={scope} title={inProject&&project?project.name:'The Birthday Cake'}/>;
}
function ProductionEditor({scope,title}:{scope:string;title:string}) {
  const providerKey=useAPIConfigStore(s=>s.providers.find(p=>isRelayUrl(p.baseUrl))?.apiKey || '');
  const [key,setKey]=useState('');
  const effectiveKey=key.trim() || parseApiKeys(providerKey)[0] || '';
  const [production,setProduction]=useState<Production>(()=>newProduction(title));
  const [loaded,setLoaded]=useState(false);
  const [selected,setSelected]=useState(0);
  const [busy,setBusy]=useState(false);
  const [verification,setVerification]=useState('');
  const [modelId,setModelId]=useState<string>(OMNI_MODEL);
  const [catalog,setCatalog]=useState<string[]|null>(null);
  const verifiedKey=useRef('');
  const chosenModel=RELAY_PRODUCTION_MODELS.find(m=>m.id===modelId)||RELAY_PRODUCTION_MODELS[0];
  const modelListed=verifiedKey.current===effectiveKey&&!!catalog?.includes(chosenModel.id);
  const [message,setMessage]=useState('');
  const [preview,setPreview]=useState('');
  const [confirmTextOnly,setConfirmTextOnly]=useState(false);
  const [reviewConfirmed,setReviewConfirmed]=useState(false);
  const [resume,setResume]=useState('');
  const current=useRef(production);
  const archiveInput=useRef<HTMLInputElement>(null);
  const importing=useRef(false);
  const running=useRef(false);
  const mounted=useRef(true);
  const timer=useRef<ReturnType<typeof setTimeout>>();
  useEffect(()=>{mounted.current=true;let active=true;readProduction(scope).then(data=>{
    if(!active)return;
    if(data){const next={...data,scenes:data.scenes.map(s=>s.state==='submitting'?{...s,state:'unknown' as const,error:'Previous submission was interrupted. Check the Relay.fast ledger before retrying.'}:s)};current.current=next;setProduction(next);const index=next.scenes.findIndex(s=>s.state!=='approved');setSelected(index<0?0:index);}
  }).catch(()=>setMessage('Could not read browser project storage.')).finally(()=>{if(active)setLoaded(true);});
    return()=>{active=false;mounted.current=false;if(timer.current)clearTimeout(timer.current);};
  },[scope]);
  function update(fn:(p:Production)=>Production) {
    if(importing.current)return;const next=fn(current.current);current.current=next;if(mounted.current)setProduction(next);void saveProduction(scope,next).catch(()=>{if(mounted.current)setMessage('Could not save to browser storage. Free up space and export the production plan.');});
  }
  function edit(id:string,patch:Partial<Scene>){update(p=>({...p,scenes:p.scenes.map(s=>s.id===id?{...s,...patch}:s)}));}
  const scene=production.scenes[selected];
  const promptPreview=scene?prepareScenePrompt(production,scene):undefined;
  const count=production.scenes.filter(s=>s.state==='approved').length;
  const isPending=scene&&['queued','running','submitting','unknown'].includes(scene.state);
  useEffect(()=>{setConfirmTextOnly(false);setReviewConfirmed(false);setResume('');},[scene?.id]);
  useEffect(()=>{
    let active=true;let object='';
    setPreview(scene?.remoteUrl||'');
    if(scene?.assetId)getAsset(scene.assetId).then(blob=>{if(active&&blob){object=URL.createObjectURL(blob);setPreview(object);}}).catch(()=>{});
    return()=>{active=false;if(object)URL.revokeObjectURL(object);};
  },[scene?.assetId,scene?.remoteUrl]);
  async function incorporate(id:string,job:RelayJob) {
    if(job.status==='failed'){edit(id,{state:'failed',error:job.error||'Provider reported a failure.',jobId:job.id||current.current.scenes.find(s=>s.id===id)?.jobId});return;}
    if(job.status==='completed'){
      const jobId=job.id||current.current.scenes.find(s=>s.id===id)?.jobId;
      edit(id,{state:'review',remoteUrl:job.url,jobId,error:undefined});
      try{
        const blob=job.url?await (await fetch(job.url)).blob():jobId?await getRelayVideoBlob(effectiveKey,jobId):undefined;
        if(blob?.type.startsWith('video/')){const assetId=crypto.randomUUID();await putAsset(assetId,blob);edit(id,{assetId});}
      }catch{if(mounted.current)setMessage('The video is ready, but automatic local download was unavailable. Use Download or attach the saved clip to keep a local copy.');}
      return;
    }
    edit(id,{state:job.status==='unknown'?'unknown':job.status,jobId:job.id||current.current.scenes.find(s=>s.id===id)?.jobId,error:undefined});
  }
  async function poll(id:string,jobId:string){
    if(!mounted.current)return;
    try{const job=await retrieveRelayVideo(effectiveKey,jobId);await incorporate(id,job);if(mounted.current&&['queued','running','unknown'].includes(job.status))timer.current=setTimeout(()=>void poll(id,jobId),5000);}
    catch(e){edit(id,{state:'unknown',error:e instanceof Error?e.message:'Status unavailable.'});}
  }
  async function run(){
    if(!scene||!canGenerate(current.current.scenes,selected)||!effectiveKey||!modelListed||!scene.prompt.trim()||!confirmTextOnly||running.current)return;
    let prompt:string;
    try{prompt=buildScenePrompt(current.current,scene);}catch(e){setMessage(e instanceof Error?e.message:'Invalid prompt. No request was sent.');return;}
    running.current=true;setBusy(true);setMessage('');
    const id=scene.id;
    // Persist the ambiguous "submitting" state before making any paid request.
    edit(id,{state:'submitting',modelId:chosenModel.id,error:undefined,jobId:undefined,assetId:undefined,remoteUrl:undefined,media:undefined});
    try{
      await saveProduction(scope,current.current);
      const job=await submitRelayVideo(effectiveKey,{model:chosenModel.id,prompt,seconds:15,size:'720x1280'});
      await incorporate(id,job);
      if(job.id&&['queued','running','unknown'].includes(job.status))timer.current=setTimeout(()=>void poll(id,job.id!),5000);
    }catch(e){edit(id,{state:'unknown',error:(e instanceof Error?e.message:'Submission failed.')+' Check the provider ledger before retrying. No automatic retry was sent.'});}
    finally{running.current=false;if(mounted.current)setBusy(false);}
  }
  async function refresh(){
    if(!scene||busy||!effectiveKey)return;
    const id=scene.jobId||resume.trim();
    if(!id)return;
    if(timer.current)clearTimeout(timer.current);
    setBusy(true);edit(scene.id,{jobId:id});
    try{await poll(scene.id,id);}finally{if(mounted.current)setBusy(false);}
  }
  async function attach(file:File){
    if(importing.current)return;
    if(!scene||!file.type.startsWith('video/')){setMessage('Choose a video file.');return;}
    const assetId=crypto.randomUUID();
    try{await putAsset(assetId,file);edit(scene.id,{assetId,remoteUrl:undefined,media:undefined,state:'review',error:undefined});setMessage('Clip saved locally. Review it before approval.');}catch{setMessage('Unable to store clip. Check browser storage space.');}
  }
  async function references(files:FileList|null){
    if(!files||importing.current)return;
    for(const file of Array.from(files)){
      const kind=file.type.startsWith('image/')?'image':file.type.startsWith('audio/')?'audio':null;
      if(!kind){setMessage('Only image and audio references are accepted.');continue;}
      const id=crypto.randomUUID();
      try{await putAsset(id,file);update(p=>({...p,references:[...p.references,{id,name:file.name,kind,description:''}]}));}catch{setMessage('Unable to store reference.');}
    }
  }
  async function verify(){setBusy(true);setVerification('');setCatalog(null);verifiedKey.current='';try{const models=await checkRelayKey(effectiveKey);verifiedKey.current=effectiveKey;setCatalog(models);const available=RELAY_PRODUCTION_MODELS.filter(m=>models.includes(m.id));setVerification('Connected • '+available.length+' video generation model(s) listed for this key. Listing does not confirm a working source.');}catch(e){setVerification(e instanceof Error?e.message:'Connection failed.');}finally{setBusy(false);}}
  function approve(){
    if(importing.current||!scene||!reviewConfirmed||!preview||scene.state!=='review'||!scene.media||!production.scenes.slice(0,selected).every(s=>s.state==='approved'))return;
    edit(scene.id,{state:'approved'});if(selected+1<production.scenes.length)setSelected(selected+1);
  }
  async function importArchive(file:File){
    if(busy||running.current||importing.current)return;
    if(current.current.scenes.some(s=>['submitting','queued','running','unknown'].includes(s.state))){setMessage('Resolve active or uncertain generation jobs before importing.');return;}
    if(current.current.scenes.some(s=>s.prompt||s.dialogue||s.notes||s.assetId||s.state!=='draft')||current.current.references.length){
      if(!window.confirm('Replace this browser’s current production with the archive? Existing project data will be replaced.'))return;
    }
    importing.current=true;setBusy(true);setMessage('');
    try{
      const result=await parseProductionArchive(file);
      if(timer.current)clearTimeout(timer.current);
      await storeImportedProduction(scope,result.production,result.assets);
      current.current=result.production;setProduction(result.production);
      const next=result.production.scenes.findIndex(s=>s.state!=='approved');
      setSelected(next<0?0:next);setConfirmTextOnly(false);setReviewConfirmed(false);
      setMessage('Production restored: '+result.production.scenes.filter(s=>s.state==='approved').length+' previously completed scenes, '+result.production.references.length+' references. No generation request was made.');
    }catch(e){setMessage('Import unsuccessful: '+(e instanceof Error?e.message:'Unable to store production.'));}
    finally{importing.current=false;setBusy(false);}
  }
  function exportPlan(){
    const data={...production,scenes:production.scenes.map(({assetId,...s})=>s),references:production.references.map(({id,...r})=>r)};
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));download(url,production.title.replace(/[^a-z0-9]+/gi,'-')+'-production.json');setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  if(!loaded)return <div className="flex flex-1 items-center justify-center"><Loader2 className="animate-spin"/></div>;
  return <div className="flex-1 h-full overflow-y-auto bg-background">
    <div className="mx-auto max-w-[1400px] p-4 md:p-7 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><div><div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-widest"><Clapperboard size={15}/> Production</div><input aria-label="Production title" value={production.title} onChange={e=>update(p=>({...p,title:e.target.value}))} className="mt-1 text-2xl font-semibold bg-transparent max-w-full outline-none border-b border-transparent focus:border-border"/><p className="text-sm text-muted-foreground">{count} of {production.scenes.length} scenes approved · Video review required</p></div><div className="flex flex-wrap gap-2"><input ref={archiveInput} type="file" accept=".zip,application/zip" className="sr-only" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importArchive(f);}}/><Button variant="outline" disabled={busy} onClick={()=>archiveInput.current?.click()}><Upload size={16}/> Import production</Button><Button variant="outline" onClick={exportPlan}><Download size={16}/> Export plan</Button></div></header>
      <div className="h-1.5 bg-muted rounded-full overflow-hidden"><div className="bg-primary h-full transition-all" style={{width:(count/Math.max(1,production.scenes.length)*100)+'%'}}/></div>
      <section className={card+' space-y-3'}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Relay.fast connection</h2><p className="text-xs text-muted-foreground">15s / 720p / 9:16 requested, not guaranteed. Prices are published starting estimates.</p></div><a className="text-sm underline" href={'https://relay.fast/pricing/'+chosenModel.id} target="_blank" rel="noreferrer">Model details</a></div><div className="flex flex-wrap items-center gap-2"><input className={inputStyle+' min-w-48 flex-1'} type="password" autoComplete="off" placeholder={providerKey?'Using your configured Relay.fast key (enter to override)':'Paste API key for this session'} value={key} disabled={busy} onChange={e=>{setKey(e.target.value);setVerification('');setCatalog(null);verifiedKey.current='';setConfirmTextOnly(false);}}/><Button variant="outline" disabled={!effectiveKey||busy} onClick={verify}>Verify connection</Button></div>{verification&&<p role="status" className="text-sm">{verification}</p>}<label className="block text-sm font-medium">Video model<select className={inputStyle+' mt-1'} value={chosenModel.id} disabled={busy} onChange={e=>{setModelId(e.target.value);setConfirmTextOnly(false);}}>{RELAY_PRODUCTION_MODELS.map(m=><option key={m.id} value={m.id} disabled={catalog!==null&&verifiedKey.current===effectiveKey&&!catalog.includes(m.id)}>{m.label} · from {relaySceneEstimate(m)} / 15s{catalog!==null&&verifiedKey.current===effectiveKey&&!catalog.includes(m.id)?' (not listed for key)':''}</option>)}</select></label><p className="text-xs text-muted-foreground">{chosenModel.label}: published price from {relaySceneEstimate(chosenModel)} for the requested 15s, checked 19 Dec 2026. Actual price, length, audio and source availability may differ. No automatic fallback or paid retry.</p>{catalog!==null&&!modelListed&&<p className="text-sm text-amber-500">Selected model is not verified in your current key’s catalog. Choose a listed model or verify again.</p>}<a className="text-xs underline" href="https://relay.fast/service-status/" target="_blank" rel="noreferrer">Provider status</a><p className="text-xs text-muted-foreground">Session key is kept in memory. The connection check does not generate a video.</p></section>
      <div className="grid gap-4 xl:grid-cols-[230px_minmax(0,1fr)_320px] md:grid-cols-[190px_minmax(0,1fr)]">
      <aside className={card+' space-y-2 self-start'}><div className="flex items-center justify-between"><h2 className="font-semibold">Scene queue</h2><Button variant="ghost" size="icon" aria-label="Add scene" onClick={()=>update(p=>({...p,scenes:[...p.scenes,newScene(p.scenes.length+1)]}))}><Plus size={16}/></Button></div>{production.scenes.map((s,i)=><button key={s.id} onClick={()=>setSelected(i)} className={'flex items-center w-full rounded-lg p-2.5 text-left gap-2 '+(selected===i?'bg-primary/10 ring-1 ring-primary/30':'hover:bg-muted')}><span className="flex items-center justify-center w-7 h-7 rounded-md bg-muted text-xs shrink-0">{s.state==='approved'?<Check size={16}/>:i+1}</span><span className="min-w-0 flex-1"><span className="block text-sm font-medium truncate">{s.title}</span><span className="block text-xs text-muted-foreground">{statusText[s.state]}</span></span><ChevronRight size={14}/></button>)}</aside>
      {scene&&<main className="min-w-0 space-y-4">
      <section className={card+' space-y-4'}><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Scene {selected+1}</h2><span className="rounded-full px-3 py-1 text-xs bg-muted">{statusText[scene.state]}</span></div>
      <label className="block text-sm font-medium">Scene title<input className={inputStyle+' mt-1'} value={scene.title} disabled={isPending||scene.state==='approved'} onChange={e=>edit(scene.id,{title:e.target.value})}/></label>
      <label className="block text-sm font-medium">Scene direction<textarea rows={6} className={inputStyle+' mt-1'} value={scene.prompt} disabled={isPending||scene.state==='approved'} placeholder="Original scene action, camera, character behaviour and timing" onChange={e=>edit(scene.id,{prompt:e.target.value})}/></label>
      <label className="block text-sm font-medium">Exact dialogue<textarea rows={4} className={inputStyle+' mt-1'} value={scene.dialogue} disabled={isPending||scene.state==='approved'} placeholder="Character: exact line of dialogue" onChange={e=>edit(scene.id,{dialogue:e.target.value})}/></label>
      <label className="block text-sm font-medium">Continuity and sound notes<textarea rows={3} className={inputStyle+' mt-1'} value={scene.notes} disabled={isPending||scene.state==='approved'} placeholder="Wardrobe, lighting, voice, previous scene ending" onChange={e=>edit(scene.id,{notes:e.target.value})}/></label>
      {!production.scenes.slice(0,selected).every(s=>s.state==='approved')&&<p className="text-sm text-muted-foreground">Approve all earlier scenes before generating this one.</p>}
      {scene.error&&<p className="text-sm text-destructive" role="alert">{scene.error}</p>}
      {isPending&&<div className="space-y-2"><p className="text-sm">Job ID: {scene.jobId||'Not received'}{scene.modelId&&' · ' + scene.modelId}</p>{!scene.jobId&&<input className={inputStyle} value={resume} onChange={e=>setResume(e.target.value)} placeholder="Recover a job ID from Relay.fast"/>}<Button variant="outline" disabled={busy||!effectiveKey||!(scene.jobId||resume)} onClick={refresh}><RefreshCw size={15}/> Refresh job status</Button>{scene.state==='unknown'&&<Button variant="outline" onClick={()=>{if(window.confirm('Only reset after checking the Relay.fast ledger and confirming the previous job did not charge you or finish.'))edit(scene.id,{state:'draft',error:undefined,jobId:undefined});}}>Reset after ledger check</Button>}</div>}
      {['draft','failed'].includes(scene.state)&&<>{promptPreview&&<div className="space-y-1 text-xs"><p className={promptPreview.valid?'text-muted-foreground':'text-destructive'}>Outgoing prompt: {promptPreview.length} / {RELAY_PROMPT_LIMIT} characters.{!promptPreview.valid&&' Shorten the direction or continuity before generating; no dialogue is truncated.'}</p>{promptPreview.omitted>0&&<p className="text-muted-foreground">{promptPreview.omitted} supplementary reference description(s) omitted to fit the provider limit. Core continuity and exact dialogue are preserved.</p>}<details><summary className="cursor-pointer text-muted-foreground">Preview exact API prompt</summary><pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded border border-border p-2">{promptPreview.prompt}</pre></details></div>}<label className="flex items-start gap-2 text-sm text-muted-foreground"><input type="checkbox" className="mt-1" checked={confirmTextOnly} onChange={e=>setConfirmTextOnly(e.target.checked)}/> I understand that Relay.fast documents text input. Uploaded character and voice files are retained locally, not sent as reference inputs. Generation may charge my account.</label><Button className="w-full" disabled={busy||!effectiveKey||!modelListed||!scene.prompt.trim()||!promptPreview?.valid||!canGenerate(production.scenes,selected)||!confirmTextOnly} onClick={run}>{busy?<Loader2 className="animate-spin" size={16}/>:<Film size={16}/>} Generate scene · from {relaySceneEstimate(chosenModel)}</Button></>}
      </section>
      <section className={card+' space-y-3'}><h2 className="font-semibold">Review & delivery</h2>{preview?<video controls playsInline src={preview} className="bg-black rounded-lg w-full max-h-[520px]" onLoadedMetadata={e=>{const v=e.currentTarget;edit(scene.id,{media:{width:v.videoWidth,height:v.videoHeight,duration:v.duration}});}}/>:<div className="rounded-lg bg-muted/50 min-h-36 flex items-center justify-center text-sm text-muted-foreground"><Film size={20} className="mr-2"/> No clip attached</div>}{scene.media&&<div className="text-sm"><span>{scene.media.width} × {scene.media.height} · {scene.media.duration.toFixed(2)}s</span><div className={scene.media.width===720&&scene.media.height===1280&&Math.abs(scene.media.duration-15)<0.3?'text-green-500':'text-amber-500'}>{scene.media.width===720&&scene.media.height===1280&&Math.abs(scene.media.duration-15)<0.3?'Matches requested format':'Does not match requested format. Review before approving.'}</div></div>}<div className="flex flex-wrap gap-2"><label className="inline-flex items-center gap-2 border border-border rounded-md px-3 py-2 cursor-pointer text-sm"><Upload size={16}/> Attach completed clip<input type="file" accept="video/*" className="sr-only" disabled={isPending||scene.state==='approved'} onChange={e=>{const f=e.target.files?.[0];if(f)void attach(f);e.target.value='';}}/></label>{preview&&<Button variant="outline" onClick={()=>download(preview,scene.title+'.mp4')}><Download size={15}/> Download</Button>}</div>{scene.state==='review'&&<><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={reviewConfirmed} onChange={e=>setReviewConfirmed(e.target.checked)}/> I watched the clip and checked dialogue, visual continuity, audio and duration.</label><div className="flex flex-wrap gap-2"><Button disabled={!preview||!reviewConfirmed||!scene.media||!production.scenes.slice(0,selected).every(s=>s.state==='approved')} onClick={approve}><Check size={15}/> Approve & continue</Button><Button variant="outline" onClick={()=>{if(window.confirm('Reject this clip? A new generation may charge your account.'))edit(scene.id,{state:'draft',remoteUrl:undefined,assetId:undefined,jobId:undefined,media:undefined});}}>Reject clip</Button></div></>}</section>
      {message&&<p role="status" className="text-sm text-muted-foreground">{message}</p>}
      </main>}
      <aside className={card+' space-y-3 self-start md:col-span-2 xl:col-span-1'}><h2 className="font-semibold">Continuity library</h2><p className="text-xs text-muted-foreground">Stored on this browser. Add descriptions to include them in text prompts.</p><label className="block text-sm font-medium">Character bible<textarea rows={5} className={inputStyle+' mt-1'} value={production.continuity} onChange={e=>update(p=>({...p,continuity:e.target.value}))} placeholder="Character identity, wardrobe, personality and voice direction"/></label><label className="inline-flex items-center gap-2 cursor-pointer border border-border rounded-md px-3 py-2 text-sm"><Plus size={16}/> Add image or voice reference<input className="sr-only" type="file" accept="image/*,audio/*" multiple onChange={e=>{void references(e.target.files);e.target.value='';}}/></label>{production.references.map(r=><ReferenceAsset key={r.id} item={r} onChange={description=>update(p=>({...p,references:p.references.map(x=>x.id===r.id?{...x,description}:x)}))} onRemove={()=>{update(p=>({...p,references:p.references.filter(x=>x.id!==r.id)}));void deleteAsset(r.id);}}/>)}</aside>
      </div>
    </div>
  </div>;
}
