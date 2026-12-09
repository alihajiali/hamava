'use strict';
function normalizeProxy(value={}){
  if(typeof value.enabled!=='boolean'||typeof value.url!=='string'||value.url.length>2048)throw Error('Invalid proxy settings.');
  const url=value.url.trim();
  if(!url&&!value.enabled)return {enabled:false,url:''};
  let parsed;try{parsed=new URL(url);}catch{throw Error('Enter an HTTP proxy URL, for example http://127.0.0.1:8080.');}
  if(parsed.protocol!=='http:'||!parsed.hostname||parsed.pathname!=='/'||parsed.search||parsed.hash)throw Error('Use an HTTP proxy address without a path.');
  let username,password;
  try{username=parsed.username?decodeURIComponent(parsed.username):(value.username||'');password=parsed.username||parsed.password?decodeURIComponent(parsed.password):(value.password||'');}catch{throw Error('Invalid proxy credentials.');}
  if(typeof username!=='string'||typeof password!=='string'||username.length>512||password.length>512||/[:\r\n]/.test(username)||/[\r\n]/.test(password)||(!username&&password))throw Error('Invalid proxy credentials.');
  return {enabled:value.enabled,url:parsed.origin,...(username||password?{username,password}:{})};
}
async function applyProxy(session,value){
  const config=normalizeProxy(value);
  await session.setProxy(config.enabled?{mode:'fixed_servers',proxyRules:config.url,proxyBypassRules:'<-loopback>'}:{mode:'direct'});
  await session.closeAllConnections();
  return config;
}
function proxyWebSocket(value){
  const config=normalizeProxy(value);if(!config.enabled)return globalThis.WebSocket;
  const {WebSocket}=require('ws');const {HttpsProxyAgent}=require('https-proxy-agent');
  const address=new URL(config.url);if(config.username){address.username=config.username;address.password=config.password||'';}
  return class extends WebSocket{constructor(url){super(url,{agent:new HttpsProxyAgent(address),handshakeTimeout:30000});}};
}
function proxyFetch(value){
  const config=normalizeProxy(value);const {fetch,ProxyAgent}=require('undici');
  const dispatcher=new ProxyAgent({uri:config.url,...(config.username?{token:'Basic '+Buffer.from(config.username+':'+(config.password||'')).toString('base64')}:{})});
  return (url,options)=>fetch(url,{...options,dispatcher});
}
function encodeProxy(value,storage){
  const config=normalizeProxy(value);
  if(!storage.isEncryptionAvailable()||(process.platform==='linux'&&storage.getSelectedStorageBackend()==='basic_text'))throw Error('Secure storage is unavailable.');
  return storage.encryptString(JSON.stringify(config));
}
module.exports={normalizeProxy,applyProxy,proxyWebSocket,proxyFetch,encodeProxy};
