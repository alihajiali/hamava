'use strict';
const {app,utilityProcess,session}=require('electron');const http=require('node:http');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const assert=require('node:assert/strict');const {Media}=require('../engine/media.cjs');
app.whenReady().then(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'hamava-utility-'));const received=[];
  const server=http.createServer((req,res)=>{const chunks=[];req.on('data',b=>chunks.push(b));req.on('end',()=>{
    const body=Buffer.concat(chunks);received.push({path:req.url,method:req.method,bytes:body.length});
    if(req.url.includes('/slow'))return;
    if(req.method==='DELETE'){res.writeHead(204);return res.end();}
    if(req.url.startsWith('/upload/')){
      if(req.headers['x-goog-upload-command']==='start'){res.writeHead(200,{'x-goog-upload-url':'https://generativelanguage.googleapis.com/upload/v1beta/files?session=test'});return res.end();}
      assert.equal(body.toString(),'video fixture');res.setHeader('content-type','application/json');return res.end(JSON.stringify({file:{name:'files/test',state:'ACTIVE',uri:'https://generativelanguage.googleapis.com/files/test'}}));
    }
    res.setHeader('content-type','application/json');
    if(req.url.includes(':generateContent'))return res.end(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({summary:'fixture',segments:[]})}]}}]}));
    if(req.url.includes('/interactions'))return res.end(JSON.stringify({steps:[{type:'model_output',content:[{type:'audio',mime_type:'audio/wav',data:Buffer.from('audio').toString('base64')}]}]}));
    res.writeHead(404);res.end();
  });});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  function childRun(module,data){return new Promise((resolve,reject)=>{let result;const child=utilityProcess.fork(module,[],{stdio:'pipe',session:session.defaultSession});const timer=setTimeout(()=>{child.kill();reject(Error('Utility smoke timed out'));},15000);child.stderr.on('data',b=>console.error(b.toString()));child.on('message',message=>{console.log(JSON.stringify(message));if(message.okay||message.type==='done')result=message;if(message.okay===false||message.type==='error')reject(Error(message.message));});child.on('exit',code=>{clearTimeout(timer);code===0&&result?resolve(result):reject(Error('Utility exit '+code));});child.postMessage(data);});}
  try{
    const file=path.join(temp,'clip.mp4');await fs.writeFile(file,'video fixture');
    await childRun(path.join(__dirname,'utility-fixture.cjs'),{base:`http://127.0.0.1:${server.address().port}`,file});
    assert(received.some(r=>r.path.includes('session=test')&&r.bytes===13));assert(received.some(r=>r.method==='DELETE'));
    const video=path.join(temp,'source.mp4');const media=new Media();await media.ff(['-f','lavfi','-i','color=c=navy:s=320x180:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-c:a','aac','-shortest',video]);
    await childRun(path.join(__dirname,'../engine/worker.cjs'),{type:'start',config:{input_video:video,workdir:path.join(temp,'cache'),preview:true,mode:'tts',voice_mode:'prebuilt',chunk_duration_sec:30}});
    console.log('Utility network transport, binary upload, TTS, cancellation and offline preview: OK');
  }catch(e){console.error(e);process.exitCode=1;}
  finally{server.closeAllConnections();server.close();await fs.rm(temp,{recursive:true,force:true});app.exit(process.exitCode||0);}
});
