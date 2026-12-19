import test from 'node:test';
import assert from 'node:assert/strict';
import { videoPayload, normalizeJob, isRelayUrl, OMNI_MODEL } from '../src/lib/relay/client.ts';
import { newProduction, canGenerate, buildScenePrompt } from '../src/lib/relay/production.ts';
test('relay request requests portrait 15-second 720p settings',()=>assert.deepEqual(videoPayload({model:OMNI_MODEL,prompt:'Dialogue',seconds:15,size:'720x1280'}),{model:OMNI_MODEL,prompt:'Dialogue',seconds:'15',size:'720x1280'}));
test('normalize asynchronous results and errors',()=>{assert.equal(normalizeJob({id:'abc',status:'in_progress'}).status,'running');assert.equal(normalizeJob({data:{id:'abc',status:'completed',url:'https://example.com/video.mp4'}}).status,'completed');assert.equal(normalizeJob({status:'failed',error:{message:'failed'}}).error,'failed');});
test('proxy matches only the exact Relay.fast origin',()=>{assert(isRelayUrl('https://relay.fast/v1/videos'));assert(!isRelayUrl('https://relay.fast.example.com/v1/videos'));});
test('scene gating and dialogue preservation',()=>{const p=newProduction('Test');assert.equal(p.scenes.length,8);assert(canGenerate(p.scenes,0));assert(!canGenerate(p.scenes,1));p.scenes[0].state='approved';assert(canGenerate(p.scenes,1));p.scenes[1].dialogue='Mama: Happy birthday.';assert(buildScenePrompt(p,p.scenes[1]).includes('Mama: Happy birthday.'));});
test('Relay prompt limit enforced before network request',()=>{
  assert.equal(videoPayload({model:OMNI_MODEL,prompt:'a'.repeat(2500),seconds:15,size:'720x1280'}).prompt.length,2500);
  assert.throws(()=>videoPayload({model:OMNI_MODEL,prompt:'a'.repeat(2501),seconds:15,size:'720x1280'}),/2,500/);
});
test('Long references do not displace core continuity and exact dialogue',()=>{
  const p=newProduction('Test');const scene=p.scenes[4];
  p.continuity='Character description '.repeat(35);
  scene.prompt='A child leaves the bakery.';scene.dialogue='Teni: Thank you, ma.';scene.notes='Natural ambient audio.';
  p.references=[{id:'1',name:'Large',kind:'image',description:'x'.repeat(3000)},{id:'2',name:'Small',kind:'image',description:'Teal apron.'}];
  const result=buildScenePrompt(p,scene);
  assert(result.length<=2500);assert(result.includes(scene.dialogue));assert(result.includes(p.continuity.trim()));assert(result.includes('Teal apron.'));assert(!result.includes('x'.repeat(10)));
  scene.dialogue='D'.repeat(2500);assert.throws(()=>buildScenePrompt(p,scene),/2,500/);
});
test('alternative production models have model-specific price estimates and request IDs',async()=>{
  const {RELAY_PRODUCTION_MODELS,relaySceneEstimate}=await import('../src/lib/relay/client.ts');
  const fast=RELAY_PRODUCTION_MODELS.find(m=>m.id==='gemini-omni-fast');
  const happy=RELAY_PRODUCTION_MODELS.find(m=>m.id==='happywan');
  assert.equal(relaySceneEstimate(fast),'$0.255');
  assert.equal(relaySceneEstimate(happy),'$0.195');
  assert.equal(videoPayload({model:fast.id,prompt:'Scene',seconds:15,size:'720x1280'}).model,fast.id);
});
