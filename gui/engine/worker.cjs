'use strict';
const {parentPort,workerData}=require('node:worker_threads');
const {runPipeline}=require('./pipeline.cjs');
const {Gemini}=require('./gemini.cjs');
const controller=new AbortController();
const utilityPort=process.parentPort;
async function start(config,port,utility=false){
  const key=config.api_key;
  const emit=event=>{if(event.message&&key)event.message=event.message.split(key).join('[REDACTED]');port.postMessage(event);};
  const log=message=>emit({type:'log',message});
  const options={log};
  // Chromium uses the OS network/proxy and certificate configuration. Node workers remain available for offline CLI tests.
  if(utility){const {net}=require('electron');const proxy=require('./proxy.cjs');options.fetch=config.network_proxy?.enabled?proxy.proxyFetch(config.network_proxy):net.fetch.bind(net);options.WebSocket=proxy.proxyWebSocket(config.network_proxy||{enabled:false,url:''});log(config.network_proxy?.enabled?'Network transport: HTTP proxy (Studio + Live)':'Network transport: direct');}
  try{const api=config.preview?undefined:new Gemini(key,controller.signal,options);const result=await runPipeline(config,{signal:controller.signal,emit,api});emit({type:'done',...result});}
  catch(error){if(!controller.signal.aborted){emit({type:'error',message:error.message});process.exitCode=1;}}
  finally{if(utility)setTimeout(()=>process.exit(process.exitCode||0),30);else port.close();}
}
if(utilityPort){let started=false;utilityPort.on('message',event=>{if(event.data==='cancel')controller.abort(new Error('Processing stopped.'));else if(event.data?.type==='start'&&!started){started=true;start(event.data.config,utilityPort,true);}});}
else if(parentPort){parentPort.on('message',message=>{if(message==='cancel')controller.abort(new Error('Processing stopped.'));});start(workerData,parentPort);}
