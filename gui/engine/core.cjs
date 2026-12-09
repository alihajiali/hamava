'use strict';
const crypto = require('node:crypto');

function planChunks(duration, silences, target = 300, tolerance = Math.min(60, target * .2)) {
  const chunks = []; let start = 0;
  while (duration - start > target + tolerance) {
    const ideal = start + target;
    const candidates = silences.map(([s,e]) => (s+e)/2).filter(t => t >= ideal-tolerance && t <= ideal+tolerance && t < duration-1);
    const end = candidates.sort((a,b) => Math.abs(a-ideal)-Math.abs(b-ideal))[0] ?? ideal;
    chunks.push([start,end]); start=end;
  }
  if (duration > start) chunks.push([start,duration]);
  return chunks;
}
function speechSegments(start, end, silences, max = 20) {
  const islands=[]; let cursor=start;
  for(const [s,e] of silences.filter(([,e])=>e>start).sort((a,b)=>a[0]-b[0])) {
    if(s>=end) break;
    if(s-cursor>=.35) islands.push([cursor,Math.min(s,end)]);
    cursor=Math.max(cursor,e);
  }
  if(end-cursor>=.35) islands.push([cursor,end]);
  const merged=[];
  for(const [s,e] of islands){const last=merged.at(-1);if(last&&s-last[1]<=.85&&e-last[0]<=max) last[1]=e;else merged.push([s,e]);}
  return merged.flatMap(([s,e])=>{const n=Math.ceil((e-s)/max);return Array.from({length:n},(_,i)=>[s-start+(e-s)*i/n,s-start+(e-s)*(i+1)/n]);});
}
function validateScript(script, duration) {
  if (!script || !Array.isArray(script.segments)) throw Error('پاسخ مدل فاقد بخش‌های معتبر است.');
  let previous=0;
  for(const seg of script.segments) {
    if(!Number.isFinite(seg.start_sec)||!Number.isFinite(seg.end_sec)||seg.start_sec<previous-.001||seg.start_sec<0||seg.end_sec<=seg.start_sec||seg.end_sec>duration+.05||typeof seg.narration!=='string'||!seg.narration.trim()) throw Error('زمان‌بندی یا متن پاسخ مدل معتبر نیست.');
    previous=seg.end_sec;
  }
  return script;
}
const AUDIO_RATE=24000;
const MIN_GAP=.12;
const FIT_RESERVE=.04;
const MAX_EARLY_SHIFT=.85;
function timing(segments, durations, duration, maxSpeedup=1.28) {
  if(segments.length!==durations.length) throw Error('تعداد فایل‌های صوتی با متن برابر نیست.');
  let cursor=0;
  return segments.map((segment,index)=>{
    const desired=Math.max(segment.start_sec,cursor);
    const end=index+1<segments.length?Math.min(duration,segments[index+1].start_sec-MIN_GAP):duration;
    const raw=durations[index];
    // Borrow a small amount of preceding silence before requesting another API turn.
    const shortage=Math.max(0,raw/maxSpeedup+FIT_RESERVE-(end-desired));
    const start=Math.max(cursor,segment.start_sec-MAX_EARLY_SHIFT,desired-shortage,0);
    const available=Math.max(0,end-start-FIT_RESERVE);
    if(available<.01) throw Error('فضای زمانی کافی برای گفتار وجود ندارد؛ متن یا تقسیم‌بندی را کوتاه‌تر کنید.');
    const speed=Math.max(1,Math.min(maxSpeedup,raw/available));
    const fit=raw/speed;
    cursor=start+Math.min(fit,available)+MIN_GAP;
    return {index,segment,start,available,raw,speed,fit,overflow:fit>available+1e-8};
  });
}
function placeMeasured(plans, durations, duration) {
  if(plans.length!==durations.length)throw Error('تعداد فایل‌های پردازش‌شده معتبر نیست.');
  let cursor=0;
  return plans.map((plan,index)=>{
    // Use sample-rounded duration, not raw_duration / atempo's approximate factor.
    const fit=Math.round(durations[index]*AUDIO_RATE)/AUDIO_RATE;
    const end=index+1<plans.length?Math.min(duration,plans[index+1].start-MIN_GAP):duration;
    const preferred=Math.max(plan.start,cursor);
    const shortage=Math.max(0,preferred+fit-end+FIT_RESERVE);
    const start=Math.ceil(Math.max(0,cursor,plan.segment.start_sec-MAX_EARLY_SHIFT,preferred-shortage)*AUDIO_RATE)/AUDIO_RATE;
    const available=Math.max(0,Math.floor((end-start)*AUDIO_RATE)/AUDIO_RATE);
    const overflow=fit>available+1e-8;
    cursor=start+Math.min(fit,available)+MIN_GAP;
    return {...plan,start,available,fit,overflow};
  });
}

function wav(pcm, rate=24000) {
  if(!pcm.length||pcm.length%2) throw Error('دادهٔ صوتی PCM معتبر نیست.');
  const header=Buffer.alloc(44);header.write('RIFF');header.writeUInt32LE(pcm.length+36,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(pcm.length,40);
  return Buffer.concat([header,pcm]);
}
function timestamp(sec){const ms=Math.max(0,Math.round(sec*1000));return `${String(Math.floor(ms/3600000)).padStart(2,'0')}:${String(Math.floor(ms/60000)%60).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')},${String(ms%1000).padStart(3,'0')}`;}
function srt(segments){return segments.map((s,i)=>`${i+1}\n${timestamp(s.start_sec)} --> ${timestamp(s.end_sec)}\n${s.narration.replace(/<[^>]*>/g,'').trim()}\n`).join('\n');}
function fingerprint(config,stat,extra={}){const {api_key,workdir,input_video,output_video,preview,network_proxy,...settings}=config;return crypto.createHash('sha256').update(JSON.stringify({version:2,input:input_video,size:stat.size,mtime:stat.mtimeMs,settings,...extra})).digest('hex').slice(0,24);}
// ffmpeg expects ISO 639-2 metadata, rather than a BCP-47 locale.
const tags={fa:'fas',en:'eng',ar:'ara',tr:'tur',fr:'fra',de:'deu',es:'spa',ru:'rus',zh:'zho',ja:'jpn',ko:'kor',hi:'hin',pt:'por',it:'ita',sw:'swa'};
function languageTag(code){const base=code.split('-')[0];return tags[base]||(base.length===3?base:'und');}
module.exports={planChunks,speechSegments,validateScript,timing,placeMeasured,wav,srt,fingerprint,languageTag};
