'use strict';
const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');const {spawnSync}=require('node:child_process');
const arch=process.env.HAMAVA_TARGET_ARCH||process.arch;
const platform=process.platform;
const folder=platform==='darwin'?(arch==='x64'?'mac':'mac-'+arch):platform==='win32'?(arch==='x64'?'win-unpacked':'win-'+arch+'-unpacked'):(arch==='x64'?'linux-unpacked':'linux-'+arch+'-unpacked');
const appPath=path.resolve(process.argv[2]||path.join('dist',folder,...(platform==='darwin'?['Hamava.app']:[])));
const resources=platform==='darwin'?path.join(appPath,'Contents','Resources'):path.join(appPath,'resources');
const executable=platform==='darwin'?path.join(appPath,'Contents','MacOS','Hamava'):path.join(appPath,platform==='win32'?'Hamava.exe':'hamava');
const archive=path.join(resources,'app.asar');
assert(fs.existsSync(archive),'Packaged app not found: '+archive);
if(platform==='darwin'){
  const signature=spawnSync('/usr/bin/codesign',['--verify','--deep','--strict','--verbose=2',appPath],{encoding:'utf8'});
  assert.equal(signature.status,0,signature.stderr||'Invalid macOS app signature');
}
const code=`
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
(async()=>{
  assert.equal(process.arch,${JSON.stringify(arch)},'Packaged Electron CPU');
  for(const name of ['Inter.ttf','Estedad.ttf'])await fs.stat(path.join(${JSON.stringify(archive)},'assets','fonts',name));
  const {Media}=require(path.join(${JSON.stringify(archive)},'engine','media.cjs'));
  const media=new Media();for(const name of ['ffmpeg','ffprobe'])console.log((await media.run(name,['-version'])).stdout.split('\\n')[0]);
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'hamava-packaged-'));
  try{
    const video=path.join(temp,'source.mp4');await media.ff(['-f','lavfi','-i','color=c=navy:s=320x180:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-c:a','aac','-shortest',video]);
    const {Worker}=require('node:worker_threads');
    await new Promise((resolve,reject)=>{
      let done=false;const worker=new Worker(path.join(${JSON.stringify(archive)},'engine','worker.cjs'),{workerData:{input_video:video,workdir:path.join(temp,'cache'),preview:true,mode:'tts',voice_mode:'prebuilt',chunk_duration_sec:30}});
      worker.on('message',e=>{console.log(JSON.stringify(e));if(e.type==='done'&&e.preview)done=true;if(e.type==='error')reject(Error(e.message));});
      worker.on('error',reject);worker.on('exit',code=>code===0&&done?resolve():reject(Error('Packaged worker exit '+code)));
    });
  }finally{await fs.rm(temp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});`;
const result=spawnSync(executable,['-e',code],{encoding:'utf8',env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},timeout:60000});
if(result.stdout)console.log(result.stdout);if(result.stderr)console.error(result.stderr);assert.equal(result.status,0,result.error?.message||'Packaged runtime failed');console.log(`Packaged ${platform}/${arch} runtime, media and fonts: OK`);
if(platform==='darwin'){
  const env={...process.env,HAMAVA_PACKAGED_SMOKE:'1'};delete env.ELECTRON_RUN_AS_NODE;
  const gui=spawnSync(executable,[],{encoding:'utf8',env,timeout:30000});
  if(gui.stdout)console.log(gui.stdout);if(gui.stderr)console.error(gui.stderr);
  assert.equal(gui.status,0,gui.error?.message||'Packaged macOS GUI startup failed');
  assert(gui.stdout.includes('Packaged GUI, preload and IPC: OK'),'Packaged GUI did not finish its startup check');
}
