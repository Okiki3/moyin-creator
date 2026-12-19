import test from 'node:test';
import assert from 'node:assert/strict';
import { videoPayload, normalizeJob, isRelayUrl, OMNI_MODEL } from '../src/lib/relay/client.ts';
import { newProduction, canGenerate, buildScenePrompt } from '../src/lib/relay/production.ts';
test('relay request requests portrait 15-second 720p settings',()=>assert.deepEqual(videoPayload({model:OMNI_MODEL,prompt:'Dialogue',seconds:15,size:'720x1280'}),{model:OMNI_MODEL,prompt:'Dialogue',seconds:'15',size:'720x1280'}));
test('normalize asynchronous results and errors',()=>{assert.equal(normalizeJob({id:'abc',status:'in_progress'}).status,'running');assert.equal(normalizeJob({data:{id:'abc',status:'completed',url:'https://example.com/video.mp4'}}).status,'completed');assert.equal(normalizeJob({status:'failed',error:{message:'failed'}}).error,'failed');});
test('proxy matches only the exact Relay.fast origin',()=>{assert(isRelayUrl('https://relay.fast/v1/videos'));assert(!isRelayUrl('https://relay.fast.example.com/v1/videos'));});
test('scene gating and dialogue preservation',()=>{const p=newProduction('Test');assert.equal(p.scenes.length,8);assert(canGenerate(p.scenes,0));assert(!canGenerate(p.scenes,1));p.scenes[0].state='approved';assert(canGenerate(p.scenes,1));p.scenes[1].dialogue='Mama: Happy birthday.';assert(buildScenePrompt(p,p.scenes[1]).includes('Mama: Happy birthday.'));});
