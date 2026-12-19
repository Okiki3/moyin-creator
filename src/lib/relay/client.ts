export const RELAY_BASE_URL = 'https://relay.fast/v1';
export const OMNI_MODEL = 'gemini-omni-1.2-flash';
export const RELAY_PROMPT_LIMIT = 2500;
export const RELAY_VIDEO_MODELS = [OMNI_MODEL, 'gemini-omni-fast', 'gemini-omni-edit', 'veo-3.1-lite', 'seedance-2.5', 'seedance-2.0-fast', 'happywan', 'grok-imagine-video-1.5', 'wan-2.6-i2v', 'wan-3.0', 'minimax-h3-768p'];
// Published starting prices as of 19 Dec 2026. These are estimates, not quotes.
export const RELAY_PRODUCTION_MODELS = [
  {id:OMNI_MODEL,label:'Gemini Omni 1.2 Flash',rate:0.32,unit:'video'},
  {id:'gemini-omni-fast',label:'Gemini Omni Fast',rate:0.255,unit:'video'},
  {id:'happywan',label:'Happywan',rate:0.013,unit:'second'},
  {id:'grok-imagine-video-1.5',label:'Grok Imagine Video 1.5',rate:0.036,unit:'second'},
  {id:'seedance-2.0-mini',label:'Seedance 2.0 Mini',rate:0.072,unit:'second'},
  {id:'minimax-h3-768p',label:'MiniMax H3 768p',rate:0.1,unit:'second'},
  {id:'veo-3.1-lite',label:'Veo 3.1 Lite',rate:0.12,unit:'second'},
  {id:'wan-3.0',label:'Wan 3.0',rate:0.125,unit:'second'},
  {id:'seedance-2.0-fast',label:'Seedance 2.0 Fast',rate:0.15,unit:'second'},
  {id:'viduq3-turbo',label:'Vidu Q3 Turbo',rate:0.165,unit:'second'},
  {id:'kling-3.0',label:'Kling 3.0',rate:0.175,unit:'second'},
  {id:'seedance-2.5',label:'Seedance 2.5',rate:0.27,unit:'second'},
  {id:'kling-4.5-preview',label:'Kling 4.5 Preview',rate:0.37,unit:'second'},
] as const;
export function relaySceneEstimate(model: typeof RELAY_PRODUCTION_MODELS[number], seconds=15) {
  return '$'+(model.rate*(model.unit==='second'?seconds:1)).toFixed(3).replace(/0$/,'').replace(/\.0$/,'');
}
export function isRelayUrl(value: string | URL) {
  try { return new URL(value).origin === 'https://relay.fast'; } catch { return false; }
}
export async function relayAwareFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const target = input instanceof Request ? input.url : String(input);
  if (typeof window !== 'undefined' && !(window as any).ipcRenderer && isRelayUrl(target) && !import.meta.env?.DEV) {
    const request = new Request(input, init);
    return fetch('/__api_proxy?url=' + encodeURIComponent(target), {
      method: request.method, headers: request.headers, body: ['GET','HEAD'].includes(request.method) ? undefined : await request.blob(), signal: request.signal,
    });
  }
  return fetch(input, init);
}
export type RelayStatus = 'queued' | 'running' | 'completed' | 'failed' | 'unknown';
export type RelayJob = { id?: string; status: RelayStatus; url?: string; error?: string; progress?: number };
export interface RelayVideoInput {
  model: string; prompt: string; seconds: number; size: string;
}
export function videoPayload(input: RelayVideoInput) {
  if (!input.prompt.trim()) throw new Error('Enter the scene prompt.');
  if (input.prompt.length > RELAY_PROMPT_LIMIT) throw new Error('Relay.fast prompts must be at most 2,500 characters. No request was sent.');
  if (!Number.isInteger(input.seconds) || input.seconds < 1 || input.seconds > 30) throw new Error('Invalid requested duration.');
  if (!/^\d{3,4}x\d{3,4}$/.test(input.size)) throw new Error('Invalid requested dimensions.');
  return { model: input.model, prompt: input.prompt, seconds: String(input.seconds), size: input.size };
}
export function normalizeJob(value: any): RelayJob {
  const item = value?.data && !Array.isArray(value.data) ? value.data : value;
  const raw = String(item?.status || item?.state || '').toLowerCase();
  const candidate = [item?.video_url, item?.url, item?.output?.video_url, item?.output?.url, item?.result?.video_url, item?.result?.url, item?.output?.[0]?.url, value?.data?.[0]?.url].find(x => typeof x === 'string' && /^https:\/\//.test(x));
  const id = item?.id || item?.video_id || item?.task_id || value?.id;
  const state: RelayStatus = ['failed','error','cancelled','canceled','expired'].includes(raw) ? 'failed' : ['completed','succeeded','success','done'].includes(raw) || candidate ? 'completed' : ['queued','pending','submitted'].includes(raw) ? 'queued' : ['running','processing','in_progress'].includes(raw) ? 'running' : 'unknown';
  return { id: id ? String(id) : undefined, status: state, url: candidate, error: typeof item?.error === 'string' ? item.error : item?.error?.message || (state === 'failed' ? item?.message : undefined), progress: typeof item?.progress === 'number' ? item.progress : undefined };
}
async function request(key: string, path: string, init?: RequestInit) {
  if (!key.trim()) throw new Error('Enter your Relay.fast API key first.');
  const response = await relayAwareFetch(RELAY_BASE_URL + path, { ...init, headers: { Authorization: 'Bearer ' + key.trim(), 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  if (!response.ok) {
    let details = '';
    try { const v = await response.json(); details = v?.error?.message || v?.message || ''; } catch {}
    // Never include authentication details returned by an upstream service.
    throw new Error('Relay.fast HTTP ' + response.status + (response.status === 401 || response.status === 403 ? ': check your API key' : details ? ': ' + String(details).split(key.trim()).join('[redacted]').slice(0,300) : ''));
  }
  return response;
}
export async function checkRelayKey(key: string) {
  const response = await request(key, '/models');
  const data = await response.json();
  if (!Array.isArray(data.data || data)) throw new Error('Unexpected model response.');
  return (data.data || data).map((model: any) => typeof model === 'string' ? model : model.id).filter(Boolean) as string[];
}
export async function submitRelayVideo(key: string, input: RelayVideoInput, signal?: AbortSignal) {
  const response = await request(key, '/videos', {method:'POST', body: JSON.stringify(videoPayload(input)), signal});
  const job = normalizeJob(await response.json());
  if (!job.id && !job.url) throw new Error('Submission response did not contain a job ID or video. Check the Relay.fast ledger before retrying.');
  return job;
}
export async function retrieveRelayVideo(key: string, id: string, signal?: AbortSignal) {
  return normalizeJob(await (await request(key, '/videos/' + encodeURIComponent(id), {signal})).json());
}
export async function getRelayVideoBlob(key: string, id: string, signal?: AbortSignal) {
  const response = await request(key, '/videos/' + encodeURIComponent(id) + '/content', {signal});
  const blob = await response.blob();
  if (!blob.type.startsWith('video/')) throw new Error('Relay did not return a video file.');
  return blob;
}
export async function generateRelayVideo(key: string, input: RelayVideoInput, onProgress?: (progress:number) => void, signal?: AbortSignal) {
  const start = await submitRelayVideo(key, input, signal);
  let current = start;
  onProgress?.(10);
  for (let i=0;i<180;i++) {
    if (current.status === 'failed') throw new Error(current.error || 'Video generation failed.');
    if (current.status === 'completed') {
      onProgress?.(100);
      if (current.url) return {url:current.url, taskId:start.id};
      if (start.id) return {url: URL.createObjectURL(await getRelayVideoBlob(key,start.id,signal)),taskId:start.id};
    }
    if (!start.id) throw new Error('No job ID returned.');
    await new Promise<void>((resolve,reject) => {
      if(signal?.aborted) return reject(new Error('Polling stopped; the paid job may still be running.'));
      const cancel=()=>{clearTimeout(timer);reject(new Error('Polling stopped; the paid job may still be running.'));};
      const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve();},5000);
      signal?.addEventListener('abort',cancel,{once:true});
    });
    current=await retrieveRelayVideo(key,start.id,signal);
    onProgress?.(current.progress ?? Math.min(95,10+i/2));
  }
  throw new Error('Job still pending. Check Relay.fast for job ' + start.id + ' before another submission.');
}
