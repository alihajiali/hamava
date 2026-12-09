'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const http=require('node:http');const net=require('node:net');
const {WebSocketServer}=require('ws');const {normalizeProxy,proxyWebSocket,proxyFetch,encodeProxy}=require('../engine/proxy.cjs');const {fingerprint}=require('../engine/core.cjs');
test('proxy input accepts encoded credentials but rejects unsupported schemes and paths',()=>{
  assert.deepEqual(normalizeProxy({enabled:true,url:' http://localhost:8080/ '}),{enabled:true,url:'http://localhost:8080'});
  assert.deepEqual(normalizeProxy({enabled:false,url:''}),{enabled:false,url:''});
  assert.deepEqual(normalizeProxy({enabled:true,url:'http://test:p%40ss%3Aword@localhost:8080'}),{enabled:true,url:'http://localhost:8080',username:'test',password:'p@ss:word'});
  for(const url of ['', 'socks5://localhost:1234','http://localhost/path','http://localhost/?token=secret','http://localhost:99999'])assert.throws(()=>normalizeProxy({enabled:true,url}));
});
test('proxy credentials are encrypted before persistence and insecure storage is rejected',()=>{
  let encrypted;const storage={isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=> 'keyring',encryptString:s=>{encrypted=JSON.parse(s);return Buffer.from('encrypted');}};
  assert.equal(encodeProxy({enabled:true,url:'http://sample:secret@localhost:8080'},storage).toString(),'encrypted');assert.equal(encrypted.password,'secret');assert.equal(encrypted.url,'http://localhost:8080');
  assert.throws(()=>encodeProxy({enabled:false,url:''},{isEncryptionAvailable:()=>false}));
});
test('changing the proxy preserves resumable media cache',()=>{
  const c={input_video:'/video.mp4',mode:'live'},stat={size:10,mtimeMs:20};assert.equal(fingerprint(c,stat),fingerprint({...c,network_proxy:{enabled:true,url:'http://localhost:8080'}},stat));
});
test('Live WebSocket passes through HTTP CONNECT, then connects directly when disabled',async()=>{
  const source=http.createServer(),sockets=new Set();const wss=new WebSocketServer({server:source});wss.on('connection',ws=>ws.on('message',data=>ws.send(data.toString())));
  let tunnels=0;const auth='Basic '+Buffer.from('fixture:p@ss:word').toString('base64');const proxy=http.createServer();proxy.on('connect',(req,client,head)=>{
    if(req.headers['proxy-authorization']!==auth){client.end('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n');return;}
    tunnels++;const url=new URL('http://'+req.url);const upstream=net.connect(Number(url.port),url.hostname,()=>{client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)upstream.write(head);client.pipe(upstream);upstream.pipe(client);});
    sockets.add(upstream);upstream.on('error',()=>client.destroy());client.on('error',()=>upstream.destroy());client.on('close',()=>upstream.destroy());
  });
  for(const server of [source,proxy]){server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});await new Promise(r=>server.listen(0,'127.0.0.1',r));}
  const roundTrip=ProxySocket=>new Promise((resolve,reject)=>{const ws=new ProxySocket(`ws://127.0.0.1:${source.address().port}`);const timer=setTimeout(()=>{ws.close();reject(Error('WebSocket test timed out'));},3000);ws.addEventListener('open',()=>ws.send('hello'));ws.addEventListener('message',e=>{clearTimeout(timer);ws.close();resolve(e.data);});ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('WebSocket error'));});});
  try{
    const config={enabled:true,url:`http://127.0.0.1:${proxy.address().port}`,username:'fixture',password:'p@ss:word'};
    assert.equal(await roundTrip(proxyWebSocket(config)),'hello');assert.equal(tunnels,1);
    assert.equal(await roundTrip(proxyWebSocket({enabled:false,url:''})),'hello');assert.equal(tunnels,1);
    await assert.rejects(roundTrip(proxyWebSocket({...config,password:'wrong'})));
    source.on('request',(req,res)=>{assert.equal(req.headers['proxy-authorization'],undefined);res.end('studio');});
    const response=await proxyFetch(config)(`http://127.0.0.1:${source.address().port}`,{signal:AbortSignal.timeout(3000)});assert.equal(await response.text(),'studio');assert.equal(tunnels,2);
    await assert.rejects(proxyFetch({...config,password:'wrong'})(`http://127.0.0.1:${source.address().port}`,{signal:AbortSignal.timeout(3000)}));
  }finally{for(const socket of sockets)socket.destroy();wss.close();source.close();proxy.close();}
});
