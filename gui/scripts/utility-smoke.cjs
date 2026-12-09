'use strict';
const {app,utilityProcess,session}=require('electron');const http=require('node:http');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const assert=require('node:assert/strict');const {Media}=require('../engine/media.cjs');
const {applyProxy}=require('../engine/proxy.cjs');
const net=require('node:net');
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
  let proxied=0;const proxy=http.createServer((req,res)=>{proxied++;const upstream=http.request(req.url,{method:req.method,headers:req.headers},reply=>{res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);});upstream.on('error',()=>{res.writeHead(502);res.end();});req.pipe(upstream);});
  const tunnels=new Set();let authenticated=0;
  proxy.on('connect',(req,client,head)=>{
    if(req.headers['proxy-authorization']!=='Basic '+Buffer.from('fixture:secret').toString('base64'))return client.end('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n');
    authenticated++;const target=new URL('http://'+req.url);const upstream=net.connect(Number(target.port),target.hostname,()=>{client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)upstream.write(head);client.pipe(upstream);upstream.pipe(client);});
    for(const socket of [client,upstream]){tunnels.add(socket);socket.on('error',()=>{client.destroy();upstream.destroy();});socket.on('close',()=>tunnels.delete(socket));}
  });
  await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
  function childRun(module,data){return new Promise((resolve,reject)=>{let result;const child=utilityProcess.fork(module,[],{stdio:'pipe',session:session.defaultSession});const timer=setTimeout(()=>{child.kill();reject(Error('Utility smoke timed out'));},15000);child.stderr.on('data',b=>console.error(b.toString()));child.on('message',message=>{console.log(JSON.stringify(message));if(message.okay||message.type==='done')result=message;if(message.okay===false||message.type==='error')reject(Error(message.message));});child.on('exit',code=>{clearTimeout(timer);code===0&&result?resolve(result):reject(Error('Utility exit '+code));});child.postMessage(data);});}
  try{
    const file=path.join(temp,'clip.mp4');await fs.writeFile(file,'video fixture');
    await applyProxy(session.defaultSession,{enabled:true,url:`http://127.0.0.1:${proxy.address().port}`});
    await childRun(path.join(__dirname,'utility-fixture.cjs'),{base:`http://127.0.0.1:${server.address().port}`,file});
    assert(proxied>=5,'Utility HTTP requests must pass through the proxy');
    await applyProxy(session.defaultSession,{enabled:false,url:''});const before=proxied;
    await childRun(path.join(__dirname,'utility-fixture.cjs'),{base:`http://127.0.0.1:${server.address().port}`,file});assert.equal(proxied,before,'Disabled proxy must not receive requests');
    await childRun(path.join(__dirname,'utility-fixture.cjs'),{base:`http://127.0.0.1:${server.address().port}`,file,proxy:{enabled:true,url:`http://127.0.0.1:${proxy.address().port}`,username:'fixture',password:'secret'}});assert(authenticated>0,'Authenticated utility requests must use CONNECT');
    assert(received.some(r=>r.path.includes('session=test')&&r.bytes===13));assert(received.some(r=>r.method==='DELETE'));
    const video=path.join(temp,'source.mp4');const media=new Media();await media.ff(['-f','lavfi','-i','color=c=navy:s=320x180:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-c:a','aac','-shortest',video]);
    await childRun(path.join(__dirname,'../engine/worker.cjs'),{type:'start',config:{input_video:video,workdir:path.join(temp,'cache'),preview:true,mode:'tts',voice_mode:'prebuilt',chunk_duration_sec:30}});
    console.log('Utility network transport, binary upload, TTS, cancellation and offline preview: OK');
  }catch(e){console.error(e);process.exitCode=1;}
  finally{for(const socket of tunnels)socket.destroy();proxy.closeAllConnections();proxy.close();server.closeAllConnections();server.close();await fs.rm(temp,{recursive:true,force:true});app.exit(process.exitCode||0);}
});
