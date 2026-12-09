'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {Media}=require('./media.cjs');
const {Gemini}=require('./gemini.cjs');
const {validProfile}=require('./voice-style.cjs');
const {planChunks,speechSegments,validateScript,timing,placeMeasured,wav,srt,fingerprint}=require('./core.cjs');
const {setTimeout:delay}=require('node:timers/promises');
async function exists(file){try{return (await fs.stat(file)).size>0;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
async function readJson(file){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return null;throw e;}}
async function atomicJson(file,value){await fs.writeFile(file+'.partial',JSON.stringify(value,null,2),{mode:0o600});await fs.rename(file+'.partial',file);}
async function hashFile(file){return crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');}
async function writeAudio(media,audio,dest){
  const data=audio.data;let source=dest+'.source.wav';
  if(data.subarray(0,4).toString()==='RIFF')await fs.writeFile(source,data);
  else if(audio.mime?.startsWith('audio/pcm')||audio.mime?.includes('L16')){const rate=Number(audio.mime.match(/rate=(\d+)/)?.[1]||24000);await fs.writeFile(source,wav(data,rate));}
  else{source=dest+'.source.audio';await fs.writeFile(source,data);}
  try{await media.normalize(source,dest+'.partial.wav');await fs.rename(dest+'.partial.wav',dest);}finally{await fs.rm(source,{force:true});}
}
function notesText(scripts,config){const parts=[`# ${scripts.find(s=>s.title)?.title||'Dubbed video'}`,`Language: ${config.target_language}\n`];for(const s of scripts){parts.push(`## ${s.offset.toFixed(1)}s\n`,s.summary||'');if(s.glossary?.length)parts.push(...s.glossary.map(t=>`- ${t.source}: ${t.target}`));for(const seg of s.segments)parts.push(`- [${(s.offset+seg.start_sec).toFixed(1)}s] ${seg.speaker||'Narrator'}: ${seg.narration}`);}return parts.join('\n\n');}
async function runPipeline(config,{signal,emit=()=>{},media:injectedMedia,api:injectedApi}={}) {
  const log=message=>emit({type:'log',message});
  signal?.throwIfAborted();
  if(config.voice_mode==='replicate'&&config.mode!=='tts')throw Error('صدای مشابه گوینده در حالت TTS در دسترس است.');
  const media=injectedMedia||new Media(signal);
  const info=await media.probe(config.input_video);
  if(!info.hasAudio)throw Error('ویدیو صدای قابل دوبله ندارد.');
  log(`Video: ${info.width}×${info.height} | ${info.duration.toFixed(1)}s`);
  const stat=await fs.stat(config.input_video);
  let consentHash='';if(config.voice_mode==='replicate'){
    if(!config.consent_audio)throw Error('برای شبیه‌سازی، فایل رضایت صوتی گوینده را انتخاب کنید.');
    const consentStat=await fs.stat(config.consent_audio);if(consentStat.size>25*1024*1024)throw Error('فایل رضایت صوتی باید کمتر از ۲۵ مگابایت باشد.');
    consentHash=await hashFile(config.consent_audio);
  }
  const workdir=path.join(config.workdir,fingerprint(config,stat,{consentHash}));await fs.mkdir(workdir,{recursive:true});
  const silenceFile=path.join(workdir,'silences.json');let silences=await readJson(silenceFile);
  if(!silences){log('Detecting natural pauses…');silences=await media.silences(config.input_video,info.duration);await atomicJson(silenceFile,silences);}
  const chunks=planChunks(info.duration,silences,config.chunk_duration_sec);
  log(`Planned ${chunks.length} chunks.`);
  if(config.preview){chunks.forEach(([s,e],i)=>log(`Chunk ${i+1}: ${s.toFixed(2)}s → ${e.toFixed(2)}s (${(e-s).toFixed(2)}s)`));return {preview:true};}
  const api=injectedApi||new Gemini(config.api_key,signal,{log});
  let primaryVoice=null,autoConfig=null;
  async function effectiveConfig(){
    if(config.voice_mode!=='auto')return config;
    if(autoConfig)return autoConfig;
    const profileFile=path.join(workdir,'voice-style.json');
    let profile=await readJson(profileFile);
    if(!validProfile(profile)){
      const candidates=speechSegments(0,Math.min(info.duration,120),silences);
      const span=candidates.find(([s,e])=>e-s>=5)||candidates.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
      if(!span)throw Error('گفتار کافی برای انتخاب خودکار سبک صدا پیدا نشد.');
      const sampleFile=path.join(workdir,'voice-style-sample.wav');
      try{
        log('Analyzing source vocal style and choosing a compatible narrator…');
        const sample=await media.sample(config.input_video,span[0],Math.min(15,span[1]-span[0]),sampleFile);
        profile=await api.voiceStyle(config,sample);
        if(!validProfile(profile))throw Error('سبک صدای گوینده معتبر نیست.');
        await atomicJson(profileFile,profile);
      }finally{await fs.rm(sampleFile,{force:true});}
    }
    log('Automatic voice style: '+profile.voice+' (general style match, not voice replication)');
    autoConfig={...config,voice:profile.voice,design_voice_prompt:null,source_voice_style:profile.style};
    return autoConfig;
  }
  async function getVoice(){
    if(primaryVoice)return primaryVoice.id;
    if(config.voice_mode==='replicate'){
      const sampleStart=config.voice_sample_start;
      if(sampleStart+10>info.duration)throw Error('زمان شروع نمونهٔ صدا خارج از ویدیو است.');
      const sourceFile=path.join(workdir,'voice-source.wav'),consentFile=path.join(workdir,'voice-consent.wav');
      try{log('Creating a similar voice from the selected sample…');const source=await media.sample(config.input_video,sampleStart,Math.min(config.voice_sample_duration,info.duration-sampleStart),sourceFile);await media.normalize(config.consent_audio,consentFile);const consent=await fs.readFile(consentFile);primaryVoice=await api.createVoice(config,source,consent);}
      finally{await Promise.all([fs.rm(sourceFile,{force:true}),fs.rm(consentFile,{force:true})]);}
    }else if(config.voice_mode==='auto')primaryVoice={id:(await effectiveConfig()).voice};
    else primaryVoice=await api.createVoice(config);
    return primaryVoice.id;
  }
  async function retryLive(fn){for(let attempt=0;;attempt++){try{return await fn();}catch(e){if(signal?.aborted||attempt>=2||/\b(400|401|403|404)\b/.test(e.message))throw e;log(`Retrying Live (${attempt+1}/2)…`);await delay(1000*2**attempt,undefined,{signal});}}}
  const scripts=[],globalSegments=[],chunkWavs=[];let context='';
  try{
    for(let i=0;i<chunks.length;i++){
      signal?.throwIfAborted();const [start,end]=chunks[i],duration=end-start;
      log(`=== Chunk ${i+1}/${chunks.length} [${start.toFixed(1)}s → ${end.toFixed(1)}s] ===`);
      const dir=path.join(workdir,`chunk-${String(i).padStart(4,'0')}`);await fs.mkdir(dir,{recursive:true});
      for(const entry of await fs.readdir(dir)){
        if(/^seg-\d+\.pending$/.test(entry)){
          const base=entry.replace('.pending','');
          await Promise.all(['.wav','.json','.pending'].map(ext=>fs.rm(path.join(dir,base+ext),{force:true})));
          log('Recovering interrupted audio update…');
        }
      }
      const scriptPath=path.join(dir,'script.json'),chunkWav=path.join(dir,'dubbed.wav'),completePath=path.join(dir,'complete.json');
      let script=await readJson(scriptPath),completed=await readJson(completePath);
      if(script)validateScript(script,duration);
      if(completed&&script&&await exists(chunkWav)){
        log('Resuming completed chunk from cache.');
        scripts.push({...script,offset:start});globalSegments.push(...completed.segments.map(s=>({...s,start_sec:s.start_sec+start,end_sec:s.end_sec+start})));chunkWavs.push(chunkWav);context=(context+'\n'+(script.summary||'')).slice(-5000);continue;
      }
      let files=[];
      if(config.mode==='live'){
        const spans=speechSegments(start,end,silences);const segments=[];
        for(let index=0;index<spans.length;index++){
          signal?.throwIfAborted();const [s,e]=spans[index],file=path.join(dir,`seg-${index}.wav`),metaFile=path.join(dir,`seg-${index}.json`);let meta=await readJson(metaFile);
          if(!meta||!await exists(file)){
            log(`Live segment ${index+1}/${spans.length}`);
            const pcm=await media.pcm(config.input_video,start+s,e-s);
            const frames=config.live_send_video_frames?[await media.frame(config.input_video,start+(s+e)/2)]:[];
            const liveConfig=await effectiveConfig();
            const audio=await retryLive(()=>api.live(liveConfig,pcm,frames,e-s,context));
            await writeAudio(media,audio,file);
            if(!audio.text?.trim())throw Error('مدل Live متن گفتار خروجی را برنگرداند؛ برای زیرنویس از حالت TTS استفاده کنید.');
            meta={start_sec:s,end_sec:e,narration:audio.text.trim(),source_summary:audio.source||'',speaker:'Narrator',style:'natural'};await atomicJson(metaFile,meta);
          }
          segments.push(meta);files.push(file);
        }
        script={summary:segments.map(s=>s.source_summary).join(' ').slice(-3000),segments};validateScript(script,duration);await atomicJson(scriptPath,script);
      }else{
        if(!script){const analysis=path.join(dir,'analysis.mp4');if(!await exists(analysis)){log('Preparing video clip…');await media.analysis(config.input_video,start,duration,analysis+'.partial.mp4',config.video_resolution);await fs.rename(analysis+'.partial.mp4',analysis);}log('Adapting video into target language…');script=validateScript(await api.script(config,analysis,duration,context),duration);await atomicJson(scriptPath,script);}
        for(let index=0;index<script.segments.length;index++){
          signal?.throwIfAborted();const file=path.join(dir,`seg-${index}.wav`),seg=script.segments[index];files.push(file);
          if(!await exists(file)){log(`TTS segment ${index+1}/${script.segments.length}`);const voice=!['replicate','auto'].includes(config.voice_mode)&&/student|audience|question|دانشجو/i.test(seg.speaker)?config.student_voice:await getVoice();await writeAudio(media,await api.tts(await effectiveConfig(),seg.narration,voice,seg.style),file);}
        }
      }
      let durations=[];for(const f of files)durations.push(await media.duration(f));
      let plans;
      const fittedFiles=files.map((_,index)=>path.join(dir,`fit-${index}.wav`));
      for(let attempt=0;attempt<4;attempt++){
        plans=timing(script.segments,durations,duration,config.max_speedup);
        let overflows=plans.filter(p=>p.overflow);
        if(!overflows.length){
          const actualDurations=[];
          for(const p of plans){
            await media.fit(files[p.index],p.speed,fittedFiles[p.index]);
            actualDurations.push(await media.duration(fittedFiles[p.index]));
          }
          plans=placeMeasured(plans,actualDurations,duration);
          overflows=plans.filter(p=>p.overflow);
        }
        if(!overflows.length)break;
        if(!config.condense_overflow||attempt===3)throw Error('متن دوبله در زمان ویدیو جا نمی‌شود؛ کوتاه‌سازی متن را فعال کنید یا حداکثر سرعت را افزایش دهید.');
        for(const p of overflows){log(`Condensing segment ${p.index+1} to fit ${p.available.toFixed(1)}s…`);let narration,audio;
          if(config.mode==='live'){const liveConfig=await effectiveConfig();audio=await retryLive(()=>api.live(liveConfig,null,[],p.available*.94,context,p.segment.narration));narration=audio.text?.trim();}
          else{narration=await api.condense(config,p.segment.narration,p.available*.94);const voice=!['replicate','auto'].includes(config.voice_mode)&&/student|audience|question|دانشجو/i.test(p.segment.speaker)?config.student_voice:await getVoice();audio=await api.tts(await effectiveConfig(),narration,voice,p.segment.style);}
          if(!narration)throw Error('مدل متن گفتار کوتاه‌شده را برنگرداند.');
          // Audio+text are replaced under a small transaction marker. A crash discards the pair on resume.
          const pending=path.join(dir,`seg-${p.index}.pending`);await fs.writeFile(pending,'pending');
          await writeAudio(media,audio,files[p.index]);script.segments[p.index].narration=narration;await atomicJson(scriptPath,script);
          if(config.mode==='live')await atomicJson(path.join(dir,`seg-${p.index}.json`),script.segments[p.index]);
          await fs.rm(pending,{force:true});durations[p.index]=await media.duration(files[p.index]);
        }
      }
      const placements=[],finished=[];
      for(const p of plans){placements.push({start:p.start,file:fittedFiles[p.index]});finished.push({...script.segments[p.index],start_sec:p.start,end_sec:p.start+p.fit});}
      await media.timeline(placements,duration,chunkWav+'.partial.wav');await fs.rename(chunkWav+'.partial.wav',chunkWav);await atomicJson(completePath,{segments:finished});
      chunkWavs.push(chunkWav);scripts.push({...script,offset:start});globalSegments.push(...finished.map(s=>({...s,start_sec:start+s.start_sec,end_sec:start+s.end_sec})));context=(context+'\n'+(script.summary||'')+'\n'+JSON.stringify(script.glossary||[])).slice(-5000);
    }
    signal?.throwIfAborted();
    const output=config.output_video,base=output.replace(/\.mp4$/i,'');await fs.mkdir(path.dirname(output),{recursive:true});
    const stagedSubtitle=config.export_srt?path.join(workdir,'output.srt'):null;
    if(stagedSubtitle)await fs.writeFile(stagedSubtitle,srt(globalSegments));
    const stagedVideo=base+'.partial.mp4';
    try{log('Muxing final video…');await media.mux(config,chunkWavs,info,globalSegments.length?stagedSubtitle:null,stagedVideo);signal?.throwIfAborted();await fs.rename(stagedVideo,output);}finally{await fs.rm(stagedVideo,{force:true});}
    const subtitle=stagedSubtitle?base+'.srt':null,notes=config.export_notes?base+'.notes.md':null;
    if(subtitle)await fs.copyFile(stagedSubtitle,subtitle);if(notes)await fs.writeFile(notes,notesText(scripts,config));
    log('Done! '+output);return {output,srt:subtitle,notes,workdir};
  }finally{if(primaryVoice?.remote)await api.remove(primaryVoice.remote);}
}
module.exports={runPipeline,writeAudio,atomicJson,readJson};
