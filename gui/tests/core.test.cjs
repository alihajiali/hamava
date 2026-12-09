'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {planChunks,speechSegments,validateScript,timing,wav,srt,fingerprint,languageTag}=require('../engine/core.cjs');
test('silence-aligned chunk plan covers long videos without gaps',()=>{const chunks=planChunks(1200,[[292,296],[600,606]],300);assert.equal(chunks[0][1],294);assert.equal(chunks.at(-1)[1],1200);chunks.forEach(([s,e],i)=>{assert(e>s);if(i)assert.equal(s,chunks[i-1][1]);});});
test('speech plan omits silence and bounds continuous monologues',()=>{assert.deepEqual(speechSegments(10,40,[[0,15],[20,25],[35,50]]),[[5,10],[15,25]]);const spans=speechSegments(0,100,[]);assert.equal(spans.length,5);assert(spans.every(([s,e])=>e-s<=20));assert.deepEqual(speechSegments(0,10,[[0,10]]),[]);});
test('rejects overlapping, overflowing, empty and nonfinite model segments',()=>{for(const segments of [[{start_sec:0,end_sec:4,narration:'hello'},{start_sec:3,end_sec:5,narration:'world'}],[{start_sec:0,end_sec:11,narration:'hello'}],[{start_sec:0,end_sec:4,narration:''}],[{start_sec:NaN,end_sec:4,narration:'hello'}]])assert.throws(()=>validateScript({segments},10));assert.deepEqual(validateScript({segments:[]},10),{segments:[]});});
test('overflow is marked for condensation without destroying later time slots',()=>{const plans=timing([{start_sec:0,end_sec:3},{start_sec:4,end_sec:8}],[20,2],10,1.28);assert(plans[0].overflow);assert.equal(plans[1].start,4);assert(!plans[1].overflow);assert(plans.every(p=>p.speed<=1.28));});
test('WAV has valid PCM header and subtitle timestamps carry milliseconds',()=>{const file=wav(Buffer.alloc(48000));assert.equal(file.readUInt32LE(24),24000);assert.equal(file.readUInt32LE(40),48000);const text=srt([{start_sec:59.9998,end_sec:61,narration:'Hello <pause>'}]);assert.match(text,/00:01:00,000 --> 00:01:01,000/);assert(!text.includes('<pause>'));});
test('cache excludes secrets and output path but includes language, mode and voice',()=>{const config={input_video:'/video.mp4',api_key:'a',output_video:'a.mp4',target_language:'English',voice:'Charon'};const stat={size:123,mtimeMs:5};const first=fingerprint(config,stat);assert.equal(first,fingerprint({...config,api_key:'b',output_video:'b.mp4'},stat));assert.notEqual(first,fingerprint({...config,target_language:'French'},stat));assert.notEqual(first,fingerprint({...config,voice_mode:'replicate'},stat));assert.notEqual(first,fingerprint(config,{...stat,mtimeMs:6}));assert.equal(languageTag('fa-IR'),'fas');assert.equal(languageTag('en-US'),'eng');});
test('short final speech borrows preceding silence and rejects 20ms theoretical overflows',()=>{
  const duration=173.03466666666668;
  const segments=[{start_sec:152.611,end_sec:169.9},{start_sec:171.455,end_sec:172.9}];
  const plans=timing(segments,[17.280042,2.030042],duration,1.28);
  assert(plans.every(p=>!p.overflow));assert(plans[1].start<171.455);assert(plans[1].start>=segments[1].start_sec-.85);
  assert(plans[1].start+plans[1].fit<=duration);
  const {placeMeasured}=require('../engine/core.cjs');
  const measured=placeMeasured(plans,[17.280042,1.594833],duration);
  assert(measured.every(p=>!p.overflow));assert(measured[1].start+measured[1].fit<=duration);
  assert(measured[1].start>=measured[0].start+measured[0].fit+.12-1/24000);
});
test('measured atempo overflow triggers condensation rather than silently cutting PCM',()=>{
  const {placeMeasured}=require('../engine/core.cjs');
  const plans=timing([{start_sec:0,end_sec:2}],[2.5],2,1.28);
  assert(!plans[0].overflow);
  const measured=placeMeasured(plans,[2.02],2);
  assert(measured[0].overflow);assert.equal(measured[0].fit,2.02);
});
