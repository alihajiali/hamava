'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {Gemini}=require('../engine/gemini.cjs');
function client(fn,signal=new AbortController().signal){return new Gemini('test-secret',signal,{fetch:fn});}
test('replicated voice sends a real sample and consent, never a fake text prompt',async()=>{let body;const api=client(async(url,options)=>{assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/voices');assert.equal(options.headers['x-goog-api-key'],'test-secret');body=JSON.parse(options.body);return Response.json({key:'voicekey_test'});});const voice=await api.createVoice({voice_mode:'replicate',tts_model:'gemini-3.8-flash-tts'},Buffer.from('source'),Buffer.from('consent'));assert.equal(voice.id,'voicekey_test');assert.equal(body.store,false);assert.equal(body.voice.type,'replicated');assert.equal(Buffer.from(body.voice.replicated.source_audio.data,'base64').toString(),'source');assert.equal(Buffer.from(body.voice.replicated.consent_audio.data,'base64').toString(),'consent');});
test('unsupported voice cloning produces an actionable error without a silent fallback',async()=>{let requests=0;const api=client(async()=>{requests++;return new Response('{"error":{"message":"not supported"}}',{status:403});});await assert.rejects(api.createVoice({voice_mode:'replicate'},Buffer.from('source'),Buffer.from('consent')),/صدای آماده جایگزین نشده/);assert.equal(requests,1);});
test('TTS interactions receives the replicated voice ID',async()=>{const api=client(async(_url,options)=>{const body=JSON.parse(options.body);assert.equal(body.generation_config.speech_config[0].voice,'voicekey_test');return Response.json({output_audio:{data:Buffer.from('audio').toString('base64'),mime_type:'audio/wav'}});});const audio=await api.tts({tts_model:'gemini-3.8-flash-tts'},'سلام','voicekey_test');assert.equal(audio.data.toString(),'audio');});
test('abort stops API requests and API credentials cannot be sent to arbitrary hosts',async()=>{const controller=new AbortController();let requests=0;const api=client(async()=>{requests++;},controller.signal);await assert.rejects(api.request('https://attacker.example/file'),/نامعتبر/);controller.abort();await assert.rejects(api.request('/v1beta/test'));assert.equal(requests,0);});
test('remote Files resource is removed when script generation fails',async()=>{const removed=[];const api=client(()=>{});api.upload=async()=>({name:'files/test',uri:'x'});api.generate=async()=>{throw Error('model failed');};api.remove=async name=>removed.push(name);await assert.rejects(api.script({target_language:'English'},'clip.mp4',10,''),/model failed/);assert.deepEqual(removed,['files/test']);});
class FakeSocket extends EventTarget{
  constructor(){super();queueMicrotask(()=>this.dispatchEvent(new Event('open')));}
  send(raw){const msg=JSON.parse(raw);if(msg.setup){this.setup=msg.setup;this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({setupComplete:{}})}));}else if(msg.realtimeInput?.activityEnd){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:Buffer.alloc(10).toString('base64')}}]},outputTranscription:{text:'Hello'},turnComplete:true}})}));}}
  close(){}
}
test('Live waits for setup, collects audio and transcription, and completes a turn',async()=>{const api=new Gemini('key',new AbortController().signal,{WebSocket:FakeSocket});const result=await api.live({target_language:'English',language_code:'en-US',voice:'Charon',live_model:'gemini-4-live',live_thinking_level:'MINIMAL'},Buffer.alloc(100),[],5,'');assert.equal(result.text,'Hello');assert.equal(result.data.length,10);});
test('automatic style analysis uses general acoustic features, never the replication API',async()=>{
  const requests=[];const api=client(async(url,options)=>{requests.push(url);const body=JSON.parse(options.body);assert.equal(body.contents[0].parts[0].inlineData.mimeType,'audio/wav');assert.match(body.contents[0].parts[1].text,/not the speaker's identity/);return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({voice:'Charon',style:'A low, resonant pitch with a steady, informative cadence.'})}]}}]});});
  const profile=await api.voiceStyle({understanding_model:'test-model'},Buffer.from('source audio'));
  assert.equal(profile.voice,'Charon');assert.equal(profile.version,1);assert.equal(requests.length,1);assert(!requests[0].endsWith('/voices'));
});
test('invalid automatic voice selections fail instead of silently choosing a fixed default',async()=>{
  const api=client(async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify({voice:'unknown',style:'warm'})}]}}]}));
  await assert.rejects(api.voiceStyle({understanding_model:'test-model'},Buffer.from('audio')),/معتبر/);
});
test('TTS reads actual REST steps and carries inferred delivery style as metadata',async()=>{
  const api=client(async(_url,options)=>{const body=JSON.parse(options.body);const content=body.input[0].content[0];assert.match(content.annotations[0].style,/low pitch/);assert.equal(content.text,'Hello');return Response.json({steps:[{type:'model_output',content:[{type:'audio',mime_type:'audio/wav',data:Buffer.from('rendered').toString('base64')}]}]});});
  const result=await api.tts({tts_model:'gemini-3.8-flash-tts',source_voice_style:'low pitch, steady cadence'},'Hello','Charon','calm');assert.equal(result.data.toString(),'rendered');assert.equal(result.mime,'audio/wav');
});
test('network failures report the upload phase and underlying cause, without secret URLs',async()=>{
  const cause=Object.assign(Error('connect failed'),{code:'ECONNRESET'});const api=client(async()=>{throw new TypeError('fetch failed',{cause});});
  await assert.rejects(api.request('/upload/v1beta/files?upload_id=private-token',{retry:false,body:Buffer.from('video')}),e=>/video upload/.test(e.message)&&/ECONNRESET/.test(e.message)&&!e.message.includes('private-token')&&!e.message.includes('test-secret'));
});
