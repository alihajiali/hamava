'use strict';
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const path=require('node:path');
const syncFs=require('node:fs');
const {languageTag}=require('./core.cjs');
function binaries() {
  const tools=require('./platform.cjs').mediaPaths();
  for(const [name,file] of Object.entries(tools)){
    const stat=syncFs.statSync(file);
    if(!stat.isFile())throw Error(name+' is not a regular executable file.');
    if(process.platform!=='win32'&&(stat.mode&0o111)!==0o111){
      try{syncFs.chmodSync(file,(stat.mode&0o777)|0o111);}
      catch(error){throw Error('مجوز اجرای '+name+' قابل اصلاح نیست. برنامه را از مسیر قابل‌نوشتن اجرا یا دوباره نصب کنید. '+error.message);}
    }
    syncFs.accessSync(file,syncFs.constants.X_OK);
  }
  return tools;
}
class Media {
  constructor(signal,tools=binaries()){this.signal=signal;this.tools=tools;}
  run(tool,args,{binary=false,maxBytes=128*1024*1024,onStderr}={}){
    this.signal?.throwIfAborted();
    return new Promise((resolve,reject)=>{
      let child;
      try{child=spawn(this.tools[tool],args,{windowsHide:true,stdio:['ignore','pipe','pipe']});}
      catch(error){return reject(Error('اجرای '+tool+' ممکن نشد. اگر فایل ناقص است، در پوشه gui دستور npm run repair:media را اجرا کنید. '+error.message));}
      const out=[];let err='',size=0,settled=false,killTimer;
      const abort=()=>{child.kill('SIGTERM');killTimer=setTimeout(()=>child.kill('SIGKILL'),1500);};
      const done=(error,result)=>{if(settled)return;settled=true;clearTimeout(killTimer);this.signal?.removeEventListener('abort',abort);error?reject(error):resolve(result);};
      this.signal?.addEventListener('abort',abort,{once:true});
      child.stdout.on('data',b=>{size+=b.length;if(size>maxBytes){abort();done(Error('حجم خروجی پردازش رسانه بیش از حد مجاز است.'));}else out.push(b);});
      child.stderr.on('data',b=>{const text=b.toString();onStderr?.(text);err=(err+text).slice(-16000);});
      child.on('error',e=>done(Error(`اجرای ${tool} ممکن نشد: ${e.message}. در پوشه gui دستور npm run repair:media را اجرا کنید.`)));
      child.on('close',code=>{if(this.signal?.aborted)return done(this.signal.reason||Error('متوقف شد'));if(code!==0)return done(Error(`${tool}: ${err}`));const stdout=Buffer.concat(out);done(null,{stdout:binary?stdout:stdout.toString(),stderr:err});});
    });
  }
  ff(args,options){return this.run('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y',...args],options);}
  async probe(file){const {stdout}=await this.run('ffprobe',['-v','error','-show_format','-show_streams','-of','json',file]);const d=JSON.parse(stdout);const v=d.streams?.find(s=>s.codec_type==='video');const duration=Number(d.format?.duration||v?.duration);if(!v||!(duration>0))throw Error('فایل ویدیو معتبر نیست.');return {duration,width:v.width,height:v.height,hasAudio:d.streams.some(s=>s.codec_type==='audio')};}
  async duration(file){const {stdout}=await this.run('ffprobe',['-v','error','-show_entries','format=duration','-of','json',file]);const duration=Number(JSON.parse(stdout).format.duration);if(!(duration>0))throw Error('فایل صوتی خالی است.');return duration;}
  async silences(file,duration){let text='';await this.run('ffmpeg',['-hide_banner','-nostats','-nostdin','-i',file,'-vn','-af','silencedetect=noise=-32dB:d=0.45','-f','null','-'],{onStderr:t=>{text+=t;}});const result=[];let start=null;for(const m of text.matchAll(/silence_(start|end):\s*([\d.]+)/g)){if(m[1]==='start')start=Number(m[2]);else{result.push([start??0,Number(m[2])]);start=null;}}if(start!==null)result.push([start,duration]);return result;}
  async pcm(file,start,duration){return (await this.ff(['-ss',String(start),'-i',file,'-t',String(duration),'-vn','-ac','1','-ar','16000','-f','s16le','pipe:1'],{binary:true})).stdout;}
  async frame(file,time){return (await this.ff(['-ss',String(time),'-i',file,'-frames:v','1','-vf','scale=768:-2','-f','image2pipe','-c:v','mjpeg','pipe:1'],{binary:true})).stdout;}
  async sample(file,start,duration,out){await this.ff(['-ss',String(start),'-i',file,'-t',String(duration),'-vn','-ac','1','-ar','24000','-c:a','pcm_s16le',out]);return fs.readFile(out);}
  async normalize(source,out){await this.ff(['-i',source,'-ac','1','-ar','24000','-c:a','pcm_s16le',out]);}
  async analysis(file,start,duration,out,resolution='low'){const heights={low:360,medium:540,high:720};await this.ff(['-ss',String(start),'-i',file,'-t',String(duration),'-vf',`scale=-2:${heights[resolution]||360},fps=2`,'-c:v','libx264','-preset','veryfast','-crf','30','-c:a','aac','-b:a','48k',out]);}
  async fit(source,speed,out){if(Math.abs(speed-1)<1e-8){await fs.copyFile(source,out);return;}await this.ff(['-i',source,'-af',`atempo=${speed.toFixed(7)}`,'-ac','1','-ar','24000','-c:a','pcm_s16le',out]);}
  async timeline(placements,duration,out){
    // Stream each aligned PCM clip into a sparse, fixed-length WAV. Memory stays bounded.
    const bytes=Math.round(duration*24000)*2;
    if(bytes+36>0xffffffff)throw Error('مدت بخش برای WAV بیش از حد بزرگ است.');
    const header=Buffer.alloc(44);header.write('RIFF');header.writeUInt32LE(bytes+36,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(24000,24);header.writeUInt32LE(48000,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(bytes,40);
    const handle=await fs.open(out,'w');
    try{await handle.write(header);await handle.truncate(bytes+44);let previous=0;
      for(const {start,file} of placements){this.signal?.throwIfAborted();const pcm=(await this.ff(['-i',file,'-f','s16le','-ac','1','-ar','24000','pipe:1'],{binary:true})).stdout;const pos=Math.round(start*24000)*2;if(pos<previous)throw Error(`هم‌پوشانی صدا در زمان ${start.toFixed(3)} ثانیه؛ مدت واقعی فایل باید دوباره زمان‌بندی شود.`);if(pos+pcm.length>bytes)throw Error(`صدای بخش پایانی ${((pos+pcm.length-bytes)/48000).toFixed(3)} ثانیه از ویدیو بلندتر است؛ متن باید کوتاه‌تر شود.`);await handle.write(pcm,0,pcm.length,44+pos);previous=pos+pcm.length;}
    }finally{await handle.close();}
  }
  async mux(config,chunkWavs,info,subtitle,out){
    // Concat demuxer avoids loading full-length audio into memory or dozens of inputs.
    const list=path.join(path.dirname(chunkWavs[0]),'concat.txt');
    const quote=s=>s.replace(/'/g,"'\\''");
    await fs.writeFile(list,chunkWavs.map(f=>`file '${quote(path.resolve(f).replace(/\\/g,'/'))}'`).join('\n'));
    const args=['-i',config.input_video,'-f','concat','-safe','0','-i',list];
    if(subtitle)args.push('-i',subtitle);
    if(config.original_volume>0&&info.hasAudio)args.push('-filter_complex',`[0:a]volume=${config.original_volume}[orig];[orig][1:a]amix=inputs=2:duration=first:normalize=0[a]`,'-map','0:v:0','-map','[a]');else args.push('-map','0:v:0','-map','1:a:0');
    const tag=languageTag(config.language_code);
    if(subtitle)args.push('-map','2:0','-c:s','mov_text','-metadata:s:s:0',`language=${tag}`);
    args.push('-c:v','copy','-c:a','aac','-b:a','192k','-metadata:s:a:0',`language=${tag}`,'-t',String(info.duration),'-movflags','+faststart',out);
    await this.ff(args);
  }
}
module.exports={Media,binaries};
