'use strict';
const fs=require('node:fs/promises');
const {setTimeout:delay}=require('node:timers/promises');
const {VOICES,validProfile,stylePrompt}=require('./voice-style.cjs');
const BASE='https://generativelanguage.googleapis.com';
const schema={type:'OBJECT',required:['summary','segments'],properties:{title:{type:'STRING'},summary:{type:'STRING'},glossary:{type:'ARRAY',items:{type:'OBJECT',required:['source','target'],properties:{source:{type:'STRING'},target:{type:'STRING'}}}},segments:{type:'ARRAY',items:{type:'OBJECT',required:['start_sec','end_sec','narration','speaker'],properties:{start_sec:{type:'NUMBER'},end_sec:{type:'NUMBER'},narration:{type:'STRING'},speaker:{type:'STRING'},source_summary:{type:'STRING'},style:{type:'STRING'}}}}}};
function textOf(response){return response.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('')||'';}
function prompt(config,duration,context){return `You are a professional video dubbing director. Adapt the supplied video into fluent natural ${config.target_language} (${config.language_code}). Subject: ${config.course_topic||'infer from video'}. Prior context: ${context}. Preserve meaning, tone, visual references and technical accuracy. Never invent content. Use natural target-language equivalents ${config.keep_english_terms?'but keep established English technical terms where natural':'and translate technical terms where natural'}. Return JSON matching the schema. Narration contains ONLY spoken words, without stage directions or markup. Write numbers and equations as spoken in the target language. Use coherent speech segments of approximately 6–20 seconds with breathing room, and no narration during pure silence. All start_sec and end_sec values must be non-overlapping, chronological and relative to this ${duration.toFixed(3)}-second clip, within [0,${duration.toFixed(3)}]. Fit each segment into its own time slot at a natural speaking pace. Speakers must be identified consistently; use student or audience for questions. Summary, glossary target terms, title and narration must all be in ${config.target_language}. style is a brief English vocal delivery cue. Do not copy dialogue from earlier context into this clip.`;}
function requestPhase(url,method,body){
  const path=new URL(url).pathname;
  if(path.includes('/upload/')&&Buffer.isBuffer(body))return 'video upload';
  if(path.includes('/upload/'))return 'upload-session creation';
  if(path.includes(':generateContent'))return 'model generation';
  if(path.endsWith('/interactions'))return 'speech synthesis';
  if(path.includes('/files/'))return method==='DELETE'?'remote-file cleanup':'video processing';
  if(path.includes('/voices'))return 'voice configuration';
  return 'Gemini API connection';
}
function networkError(error,phase){
  if(error.status)return error;
  const codes=[error.cause?.code,error.code,...(error.cause?.errors||[]).map(e=>e.code)].filter(Boolean);
  const detail=[...new Set(codes)].join(', ')||error.cause?.message||error.message||'Connection failed';
  const wrapped=Error('Gemini network error during '+phase+': '+detail+'. Check the network / VPN / proxy and retry.');wrapped.cause=error;return wrapped;
}
class Gemini {
  constructor(key,signal,options={}){this.key=key;this.signal=signal;this.fetch=options.fetch||fetch;this.WebSocket=options.WebSocket||globalThis.WebSocket;this.log=options.log||(()=>{});}
  async request(endpoint,{method='POST',body,headers={},retry=true,signal=this.signal}={}){
    const url=endpoint.startsWith('https://')?endpoint:BASE+endpoint;
    if(new URL(url).origin!==BASE)throw Error('آدرس API نامعتبر است.');
    const phase=requestPhase(url,method,body);
    if(method!=='DELETE')this.log('Gemini: '+phase+'…');
    for(let attempt=0;;attempt++){
      signal?.throwIfAborted();
      try{
        const response=await this.fetch(url,{method,headers:{'x-goog-api-key':this.key,...(body===undefined?{}:{'content-type':'application/json'}),...headers},body:body===undefined?undefined:typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(240000)]):AbortSignal.timeout(240000)});
        if(!response.ok){const data=await response.text();const error=Error(`Gemini (${response.status}): ${data.slice(0,2000)}`);error.status=response.status;throw error;}
        return response;
      }catch(e){if(signal?.aborted)throw signal.reason;if(!retry||attempt>=2||(e.status&&e.status!==429&&e.status<500))throw networkError(e,phase);this.log('Retrying '+phase+' ('+(attempt+1)+'/2)…');await delay(1500*2**attempt,undefined,{signal});}
    }
  }
  async json(endpoint,options){const response=await this.request(endpoint,options);return response.status===204?{}:response.json();}
  async generate(model,parts,generationConfig={}){
    if(!/^[a-zA-Z0-9._-]+$/.test(model))throw Error('نام مدل معتبر نیست.');
    const response=await this.json(`/v1beta/models/${model}:generateContent`,{body:{contents:[{role:'user',parts}],generationConfig}});
    if(response.promptFeedback?.blockReason)throw Error(`Gemini: ${response.promptFeedback.blockReason}`);
    return response;
  }
  async upload(file){
    const stat=await fs.stat(file);
    const response=await this.request('/upload/v1beta/files',{headers:{'X-Goog-Upload-Protocol':'resumable','X-Goog-Upload-Command':'start','X-Goog-Upload-Header-Content-Length':String(stat.size),'X-Goog-Upload-Header-Content-Type':'video/mp4'},body:{file:{display_name:'Dub Studio video chunk'}}});
    const uploadUrl=response.headers.get('x-goog-upload-url');if(!uploadUrl)throw Error('Gemini آدرس بارگذاری را برنگرداند.');
    const bytes=await fs.readFile(file);
    const result=await this.json(uploadUrl,{body:bytes,retry:false,headers:{'content-type':'video/mp4','X-Goog-Upload-Offset':'0','X-Goog-Upload-Command':'upload, finalize'}});
    let remote=result.file;if(!remote?.name)throw Error('پاسخ بارگذاری معتبر نیست.');
    try{const deadline=Date.now()+600000;
      while(remote.state!=='ACTIVE'){
        if(remote.state==='FAILED'||Date.now()>deadline)throw Error('پردازش ویدیو در Gemini انجام نشد.');
        await delay(2000,undefined,{signal:this.signal});remote=await this.json('/v1beta/'+remote.name,{method:'GET'});
      }
      return remote;
    }catch(e){await this.remove(remote.name);throw e;}
  }
  async remove(name){if(!/^(files|voices)\/[a-zA-Z0-9_-]+$/.test(name))return;try{await this.request('/v1beta/'+name,{method:'DELETE',retry:false,signal:AbortSignal.timeout(5000)});}catch{/* Best-effort remote cleanup even after cancellation. */}}
  async script(config,file,duration,context){const uploaded=await this.upload(file);try{const result=await this.generate(config.understanding_model,[{fileData:{fileUri:uploaded.uri,mimeType:'video/mp4'}},{text:prompt(config,duration,context)}],{responseMimeType:'application/json',responseSchema:schema});const text=textOf(result);if(!text)throw Error('مدل متن دوبله برنگرداند.');return JSON.parse(text);}finally{await this.remove(uploaded.name);}}
  async condense(config,text,target){const response=await this.generate(config.understanding_model,[{text:`Rewrite this ${config.target_language} narration more concisely while preserving its exact meaning. It must take less than ${target.toFixed(1)} seconds at a natural pace. Return only spoken narration, no quotes or notes.\n${text}`}]);const shorter=textOf(response).trim();if(!shorter)throw Error('مدل متن کوتاه‌شده برنگرداند.');return shorter;}
  async voiceStyle(config,sample){
    const response=await this.generate(config.understanding_model,[{inlineData:{mimeType:'audio/wav',data:sample.toString('base64')}},{text:stylePrompt()}],{responseMimeType:'application/json',responseSchema:{type:'OBJECT',required:['voice','style'],properties:{voice:{type:'STRING',enum:Object.keys(VOICES)},style:{type:'STRING'}}}});
    const profile={...JSON.parse(textOf(response)),version:1};
    if(!validProfile(profile))throw Error('تحلیل سبک صدای گوینده پاسخ معتبر برنگرداند.');
    return {version:1,voice:profile.voice,style:profile.style.trim()};
  }
  async createVoice(config,source,consent){
    if(config.voice_mode==='replicate'){
      if(!source?.length||!consent?.length)throw Error('نمونه صدای گوینده و فایل رضایت صوتی لازم است.');
      try{const response=await this.json('/v1beta/voices',{retry:false,body:{store:false,voice:{type:'replicated',model:config.tts_model,replicated:{source_audio:{data:source.toString('base64'),mime_type:'audio/wav'},consent_audio:{data:consent.toString('base64'),mime_type:'audio/wav'}}}}});const voice=response.voice||response;if(!voice.key&&!voice.id)throw Error('شناسهٔ صدا دریافت نشد.');return {id:voice.key||voice.id};}
      catch(e){if(this.signal?.aborted)throw e;throw Error('ساخت صدای مشابه توسط Gemini انجام نشد؛ مدل، دسترسی حساب و فایل رضایت صوتی را بررسی کنید. صدای آماده جایگزین نشده است. '+e.message);}
    }
    if(config.design_voice_prompt){const response=await this.json('/v1beta/voices',{retry:false,body:{store:true,voice:{type:'prompted',model:config.tts_model,language_code:config.language_code,display_name:'Dub Studio narrator',prompted:{input:config.design_voice_prompt}}}});const voice=response.voice||response;if(!voice.id)throw Error('طراحی صدا شناسه برنگرداند.');return {id:voice.id,remote:'voices/'+voice.id};}
    return {id:config.voice};
  }
  async tts(config,text,voice,style=''){
    style=[config.source_voice_style,style].filter(Boolean).join('. ');
    if(/^gemini-(?:3\.[89]|[4-9])/.test(config.tts_model)){
      const response=await this.json('/v1beta/interactions',{retry:true,body:{model:config.tts_model,input:[{type:'user_input',content:[{type:'text',text,annotations:[{type:'speech_metadata',...(style?{style}:{})}]}]}],response_format:{type:'audio'},generation_config:{speech_config:[{voice}]}}});
      const audio=response.output_audio||response.outputAudio;
      // Interactions may also return audio as content in output turns.
      const contentAudio=[...(response.steps||[]),...(response.outputs||[])].filter(o=>!o.type||o.type==='model_output').flatMap(o=>o.content||[]).filter(c=>c.type==='audio'&&c.data).at(-1);
      if(!(audio?.data||contentAudio?.data))throw Error('مدل TTS صدایی برنگرداند.');
      return {data:Buffer.from(audio?.data||contentAudio.data,'base64'),mime:audio?.mime_type||contentAudio?.mime_type||'audio/pcm;rate=24000'};
    }
    const voiceConfig=/^voice(?:_|key_)/.test(voice)?{voice}:{prebuiltVoiceConfig:{voiceName:voice}};
    const response=await this.generate(config.tts_model,[{text:`Speak in ${config.target_language}. ${style}\n${text}`}],{responseModalities:['AUDIO'],speechConfig:{voiceConfig}});
    const audio=response.candidates?.[0]?.content?.parts?.find(p=>p.inlineData)?.inlineData;
    if(!audio?.data)throw Error('مدل TTS صدایی برنگرداند.');return {data:Buffer.from(audio.data,'base64'),mime:audio.mimeType||'audio/pcm;rate=24000'};
  }
  async live(config,pcm,frames,duration,context,shortenText){
    this.signal?.throwIfAborted();
    return new Promise((resolve,reject)=>{
      const ws=new this.WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(this.key)}`);
      let settled=false,setup=false;const audio=[];let transcript='',source='',rate=24000;
      const cleanup=()=>{clearTimeout(timer);this.signal?.removeEventListener('abort',abort);try{ws.close();}catch{}};
      const done=(error,result)=>{if(settled)return;settled=true;cleanup();error?reject(error):resolve(result);};
      const abort=()=>done(this.signal.reason||Error('متوقف شد'));
      this.signal?.addEventListener('abort',abort,{once:true});
      const timer=setTimeout(()=>done(Error('پاسخ Live در زمان مجاز دریافت نشد.')),180000);
      const send=data=>ws.send(JSON.stringify(data));
      ws.addEventListener('open',()=>{
        const instruction=`You are a professional narrator dubbing video into ${config.target_language} (${config.language_code}). Preserve meaning, visual references, speaker tone and timing, in natural fluent speech. Subject: ${config.course_topic}. Prior context: ${context}. ${config.source_voice_style?`Use this general vocal delivery style: ${config.source_voice_style}.`:""} Speak ONLY target-language narration without commentary. ${config.keep_english_terms?'Keep established English technical terms where natural.':'Prefer target-language technical terms.'}`;
        const generationConfig={responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:config.voice}}}};
        if(config.live_model==='gemini-4-live')generationConfig.thinkingConfig={thinkingLevel:config.live_thinking_level};
        send({setup:{model:'models/'+config.live_model,generationConfig,systemInstruction:{parts:[{text:instruction}]},inputAudioTranscription:{},outputAudioTranscription:{},realtimeInputConfig:{automaticActivityDetection:{disabled:true}}}});
      });
      ws.addEventListener('message',async event=>{try{
        const raw=typeof event.data==='string'?event.data:await event.data.text();const msg=JSON.parse(raw);
        if(msg.error)return done(Error('Gemini Live: '+(msg.error.message||JSON.stringify(msg.error))));
        if(msg.setupComplete&&!setup){setup=true;
          if(shortenText){send({clientContent:{turns:[{role:'user',parts:[{text:`Re-speak this ${config.target_language} narration in less than ${duration.toFixed(1)} seconds without losing meaning. Only speak narration:\n${shortenText}`}]}],turnComplete:true}});}
          else{send({realtimeInput:{activityStart:{}}});for(const frame of frames)send({realtimeInput:{video:{mimeType:'image/jpeg',data:frame.toString('base64')}}});for(let offset=0;offset<pcm.length;offset+=16000)send({realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:pcm.subarray(offset,offset+16000).toString('base64')}}});send({realtimeInput:{text:`Dub this clip into ${config.target_language}, fitting within ${duration.toFixed(1)} seconds at a natural pace.`}});send({realtimeInput:{activityEnd:{}}});}
        }
        const sc=msg.serverContent;
        if(sc){for(const part of sc.modelTurn?.parts||[]){const d=part.inlineData;if(d?.data){if(!d.mimeType?.startsWith('audio/pcm'))return done(Error('Live فرمت صوتی PCM برنگرداند.'));audio.push(Buffer.from(d.data,'base64'));rate=Number(d.mimeType.match(/rate=(\d+)/)?.[1]||24000);}}transcript+=sc.outputTranscription?.text||'';source+=sc.inputTranscription?.text||'';
          if(sc.turnComplete||sc.interactionStatus==='IDLE'){if(!audio.length)return done(Error('مدل Live صدایی برنگرداند.'));done(null,{data:Buffer.concat(audio),mime:`audio/pcm;rate=${rate}`,text:transcript,source});}}
        if(msg.goAway)done(Error('جلسه Live بسته شد؛ دوباره تلاش کنید.'));
      }catch(e){done(e);}});
      ws.addEventListener('error',()=>done(Error('اتصال به Gemini Live برقرار نشد؛ شبکه و دسترسی مدل را بررسی کنید.')));
      ws.addEventListener('close',()=>{if(!settled)done(Error('اتصال Live پیش از تکمیل پاسخ قطع شد.'));});
    });
  }
}
module.exports={Gemini,textOf,prompt,schema,networkError,requestPhase};
