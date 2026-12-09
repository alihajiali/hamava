'use strict';
const assert=require('node:assert/strict');const {net}=require('electron');const {Gemini}=require('../engine/gemini.cjs');
process.parentPort.once('message',async event=>{
  const {base,file,proxy}=event.data;
  try{
    const transport=proxy?require('../engine/proxy.cjs').proxyFetch(proxy):net.fetch.bind(net);
    const api=new Gemini('fixture-key',new AbortController().signal,{fetch:(url,options)=>transport(base+new URL(url).pathname+new URL(url).search,options)});
    const script=await api.script({understanding_model:'test-model',target_language:'English'},file,2,'');assert.equal(script.summary,'fixture');
    const speech=await api.tts({tts_model:'gemini-3.8-flash-tts'},'Hello','Charon');assert.equal(speech.data.toString(),'audio');
    await assert.rejects(api.request('/v1beta/slow',{signal:AbortSignal.timeout(50),retry:false}),e=>e.name==='TimeoutError');
    process.parentPort.postMessage({okay:true,transport:proxy?'Authenticated HTTP CONNECT':'Electron net.fetch',upload:true,tts:true,abort:true});
  }catch(e){process.parentPort.postMessage({okay:false,message:e.stack});process.exitCode=1;}
  finally{setTimeout(()=>process.exit(process.exitCode||0),30);}
});
