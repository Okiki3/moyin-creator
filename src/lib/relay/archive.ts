import type { Production, Reference, Scene } from './production';

export type ProductionArchive = { production: Production; assets: Map<string, Blob> };
const SIZE_LIMIT = 150 * 1024 * 1024;
const text = (value: unknown, limit = 30000): string => {
  if (typeof value !== 'string' || value.length > limit) throw new Error('Invalid production text.');
  return value;
};
const id = (value: unknown): string => {
  const v = text(value, 100);
  if (!/^[a-zA-Z0-9_-]+$/.test(v)) throw new Error('Invalid asset identifier.');
  return v;
};
const mime = (path: string): string => {
  const ext = path.split('.').pop()?.toLowerCase();
  return ({mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',ogg:'audio/ogg'} as Record<string,string>)[ext || ''] || '';
};

// Portable production archives use ZIP_STORED (no compression); asset data stays local.
export async function parseProductionArchive(file: Blob): Promise<ProductionArchive> {
  if (file.size > SIZE_LIMIT || file.size < 30) throw new Error('Choose a production archive under 150 MB.');
  const buffer = await file.arrayBuffer();
  const d = new DataView(buffer);
  const decoder = new TextDecoder('utf-8', {fatal:true});
  const entries = new Map<string, Blob>();
  let offset = 0;
  while (offset + 4 <= buffer.byteLength && d.getUint32(offset,true) === 0x04034b50) {
    if (offset+30 > buffer.byteLength || entries.size >= 150) throw new Error('Invalid archive header.');
    const flags = d.getUint16(offset+6,true);
    const method = d.getUint16(offset+8,true);
    const packed = d.getUint32(offset+18,true), unpacked=d.getUint32(offset+22,true);
    const nameSize=d.getUint16(offset+26,true), extra=d.getUint16(offset+28,true);
    const start=offset+30+nameSize+extra, end=start+packed;
    if ((flags & ~0x0800) || method !== 0 || packed!==unpacked || end>buffer.byteLength || !nameSize || !packed) throw new Error('Unsupported or damaged archive. Use the original production ZIP.');
    const name=decoder.decode(new Uint8Array(buffer,offset+30,nameSize));
    if (!/^(manifest\.json|assets\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+)$/.test(name)||entries.has(name)) throw new Error('Invalid archive entry.');
    const type=name==='manifest.json'?'application/json':mime(name);
    if (!type) throw new Error('Unsupported media type.');
    entries.set(name, new Blob([new Uint8Array(buffer,start,packed)],{type}));
    offset=end;
  }
  if (offset+4>buffer.byteLength || d.getUint32(offset,true)!==0x02014b50) throw new Error('Archive is incomplete.');
  const manifest=entries.get('manifest.json');
  if (!manifest || manifest.size>1024*1024) throw new Error('Production manifest missing or invalid.');
  const data=JSON.parse(await manifest.text());
  if (data?.format!=='moyin-production-archive' || data.version!==1 || data.production?.version!==1) throw new Error('Unsupported production archive version.');
  const raw=data.production;
  if (!Array.isArray(raw.scenes)||!raw.scenes.length||raw.scenes.length>80||!Array.isArray(raw.references)||raw.references.length>60||!data.assets||typeof data.assets!=='object') throw new Error('Invalid production manifest.');
  const assets=new Map<string,Blob>();
  const seen=new Set<string>();
  const unique=(value:unknown)=>{const v=id(value);if(seen.has(v))throw new Error('Duplicate identifier.');seen.add(v);return v;};
  const loadAsset=(key:unknown,kind:string)=>{
    const original=id(key), path=data.assets[original];
    if (typeof path!=='string'||!entries.has(path))throw new Error('A referenced media file is missing.');
    const blob=entries.get(path)!;
    if(!blob.type.startsWith(kind+'/'))throw new Error('Unexpected media type.');
    const fresh=crypto.randomUUID();assets.set(fresh,blob);return fresh;
  };
  const scenes:Scene[]=raw.scenes.map((s:any)=>{
    const scene:Scene={id:unique(s.id),title:text(s.title,300),prompt:text(s.prompt),dialogue:text(s.dialogue),notes:text(s.notes),state:'draft'};
    if(s.assetId){
      scene.assetId=loadAsset(s.assetId,'video');
      // Approved clips are explicitly imported as previously approved by the user.
      scene.state=s.state==='approved'?'approved':'review';
    }else if(s.state==='approved')throw new Error('Approved scene is missing its video.');
    return scene;
  });
  const references:Reference[]=raw.references.map((r:any)=>{
    unique(r.id);
    if(r.kind!=='image'&&r.kind!=='audio')throw new Error('Invalid reference type.');
    return {id:loadAsset(r.id,r.kind),name:text(r.name,300),kind:r.kind,description:text(r.description)};
  });
  return {production:{version:1,title:text(raw.title,300),continuity:text(raw.continuity),scenes,references},assets};
}
