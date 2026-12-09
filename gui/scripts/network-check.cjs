'use strict';
const {app,net,session}=require('electron');
app.whenReady().then(async()=>{
  const url='https://generativelanguage.googleapis.com/v1beta/models';
  const route=await session.defaultSession.resolveProxy(url);
  console.log(JSON.stringify({systemProxyConfigured:route!=='DIRECT'}));
  for(const [name,request] of [['node',fetch],['electron',net.fetch]]){
    try{const response=await request(url,{signal:AbortSignal.timeout(15000)});await response.arrayBuffer();console.log(JSON.stringify({transport:name,httpStatus:response.status,connected:true}));}
    catch(e){console.log(JSON.stringify({transport:name,connected:false,message:e.message,code:e.cause?.code||e.code,cause:e.cause?.message}));}
  }
  app.quit();
});
