'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');
const {Media,binaries}=require('../engine/media.cjs');const {runPipeline}=require('../engine/pipeline.cjs');const {wav}=require('../engine/core.cjs');
let tools;try{tools=binaries();for(const file of Object.values(tools))require('node:fs').accessSync(file);}catch{tools=null;}
const skip=tools?false:'Bundled FFmpeg dependencies are not installed; run npm install.';
test('real bundled FFmpeg: video → timeline → dubbed MP4 and embedded subtitles', {skip},async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dub-media-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const media=new Media(new AbortController().signal,tools);const input=path.join(dir,'source.mp4');
  await media.ff(['-f','lavfi','-i','color=c=navy:s=320x180:d=6','-f','lavfi','-i','sine=frequency=440:duration=6','-c:v','libx264','-c:a','aac','-shortest',input]);
  const config={input_video:input,output_video:path.join(dir,'dub.mp4'),workdir:path.join(dir,'cache'),mode:'tts',voice_mode:'prebuilt',voice:'Charon',target_language:'English',language_code:'en-US',chunk_duration_sec:30,max_speedup:1.28,condense_overflow:true,export_srt:true,export_notes:true};
  const api={script:async()=>({summary:'A test video',segments:[{start_sec:0,end_sec:4,narration:'Hello from the JavaScript dubbing engine.',speaker:'Narrator'}]}),createVoice:async()=>({id:'Charon'}),tts:async()=>({data:wav(Buffer.alloc(2*48000)),mime:'audio/wav'})};
  const result=await runPipeline(config,{media,api});const info=await media.probe(result.output);assert(info.hasAudio);assert(Math.abs(info.duration-6)<.15);assert.equal(info.width,320);
  const {stdout}=await media.run('ffprobe',['-v','error','-show_streams','-of','json',result.output]);const streams=JSON.parse(stdout).streams;assert(streams.some(s=>s.codec_type==='subtitle'&&s.tags.language==='eng'));assert(streams.some(s=>s.codec_type==='audio'&&s.tags.language==='eng'));assert.match(await fs.readFile(result.srt,'utf8'),/JavaScript dubbing engine/);
});
test('cancellation kills a running bundled media process',{skip},async()=>{
  const controller=new AbortController(),media=new Media(controller.signal,tools);
  const work=media.ff(['-re','-f','lavfi','-i','anullsrc=r=24000:cl=mono','-f','null','-']);setTimeout(()=>controller.abort(Error('cancelled')),100);
  await assert.rejects(work,/cancelled/);
});
test('Live short final slot uses measured audio and resumes without another API request',{skip},async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dub-live-tail-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const media=new Media(new AbortController().signal,tools);const input=path.join(dir,'source.mp4');
  await media.ff(['-f','lavfi','-i','color=c=navy:s=320x180:d=6','-f','lavfi','-i','sine=frequency=440:duration=6','-c:v','libx264','-c:a','aac','-shortest',input]);
  media.silences=async()=>[[3,4.455]];
  const config={input_video:input,output_video:path.join(dir,'dub.mp4'),workdir:path.join(dir,'cache'),mode:'live',voice_mode:'prebuilt',voice:'Charon',target_language:'English',language_code:'en-US',chunk_duration_sec:30,max_speedup:1.28,condense_overflow:true,export_srt:true,export_notes:false,live_send_video_frames:false};
  let requests=0;const api={live:async(_c,_pcm,_frames,_duration,_context,condense)=>{assert(!condense,'existing pauses should avoid paid condensation');requests++;const samples=requests===1?48000:48721;return {data:wav(Buffer.alloc(samples*2)),mime:'audio/wav',text:'Test narration',source:'source'};}};
  const result=await runPipeline(config,{media,api});assert.equal(requests,2);
  const script=JSON.parse(await fs.readFile(path.join(result.workdir,'chunk-0000','complete.json')));
  const tail=script.segments.at(-1);assert(tail.start_sec<4.455);assert(tail.end_sec<=6);
  const waveDuration=await media.duration(path.join(result.workdir,'chunk-0000','dubbed.wav'));assert(Math.abs(waveDuration-6)<1/24000);
  const noApi=new Proxy({},{get:()=>()=>assert.fail('Cached Live must not call Gemini')});await runPipeline(config,{media,api:noApi});assert.equal(requests,2);
});
test('timeline refuses even a small real overrun instead of truncating the last words',{skip},async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dub-overflow-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const media=new Media(new AbortController().signal,tools),source=path.join(dir,'speech.wav');await fs.writeFile(source,wav(Buffer.alloc(2*24000*2)));
  await assert.rejects(media.timeline([{start:.005,file:source}],2,path.join(dir,'timeline.wav')),/0\.005/);
});
