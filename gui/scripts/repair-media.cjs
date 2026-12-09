'use strict';
// Download to a temporary file, validate it, then replace the incomplete executable.
const fs=require('node:fs/promises');const syncFs=require('node:fs');const path=require('node:path');const https=require('node:https');const {pipeline}=require('node:stream/promises');const {createGunzip}=require('node:zlib');const {spawnSync}=require('node:child_process');
async function response(url,redirects=0){
  if(redirects>5)throw Error('Too many download redirects.');
  if(new URL(url).protocol!=='https:')throw Error('Only HTTPS binary downloads are supported.');
  const proxy=process.env.HTTPS_PROXY||process.env.https_proxy||process.env.HTTP_PROXY||process.env.http_proxy;
  const agent=proxy?new (require('https-proxy-agent'))(proxy):undefined;
  return new Promise((resolve,reject)=>{
    const req=https.get(url,{agent,headers:{'user-agent':'Dub-Studio-media-repair','cache-control':'no-cache'}},res=>{
      if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();response(new URL(res.headers.location,url).href,redirects+1).then(resolve,reject);}
      else if(res.statusCode!==200){res.resume();reject(Error('Binary download failed: HTTP '+res.statusCode));}
      else resolve(res);
    });
    req.setTimeout(120000,()=>req.destroy(Error('Binary download timed out.')));req.on('error',reject);
  });
}
async function repair(){
  const pkg=require('ffmpeg-static/package.json');const config=pkg['ffmpeg-static'];const {mediaTarget,mediaPaths}=require('../engine/platform.cjs');const target=mediaTarget();const binary=mediaPaths().ffmpeg;
  const release=process.env[config['binary-release-tag-env-var']]||(target.platform==='win32'&&target.arch==='ia32'?'b6.0':config['binary-release-tag']);
  const base=process.env[config['binaries-url-env-var']]||'https://github.com/eugeneware/ffmpeg-static/releases/download';
  const url=`${base}/${release}/ffmpeg-${target.platform}-${target.arch}.gz`;
  const temporary=path.join(path.dirname(binary),`ffmpeg.download-${process.pid}`+(process.platform==='win32'?'.exe':''));
  console.log(`Downloading a complete FFmpeg binary for ${target.platform}/${target.arch}…`);
  try{
    const stream=await response(url);let downloaded=0,last=0;stream.on('data',chunk=>{downloaded+=chunk.length;if(Date.now()-last>2000){console.log((downloaded/1048576).toFixed(1)+' MB downloaded');last=Date.now();}});
    await pipeline(stream,createGunzip(),syncFs.createWriteStream(temporary,{flags:'wx',mode:0o755}));
    if(process.platform!=='win32')await fs.chmod(temporary,0o755);
    const check=spawnSync(temporary,['-version'],{encoding:'utf8'});
    if(check.status!==0)throw Error('Downloaded FFmpeg is not executable: '+(check.error?.message||check.stderr||check.signal));
    await fs.rename(temporary,binary);console.log(check.stdout.split('\n')[0]);
    console.log('FFmpeg repaired. Run npm test, then npm start.');
  }finally{await fs.rm(temporary,{force:true});}
}
repair().catch(error=>{console.error(error.message);process.exitCode=1;});
