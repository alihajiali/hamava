const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('studio', {
  preferences:value=>ipcRenderer.invoke('settings:preferences',value),
  saveProxy:value=>ipcRenderer.invoke('settings:proxy',value),
  status:()=>ipcRenderer.invoke('settings:status'), saveKey:key=>ipcRenderer.invoke('settings:key',key), deleteKey:()=>ipcRenderer.invoke('settings:delete'),
  chooseConsent:()=>ipcRenderer.invoke('file:consent'),
  chooseInput:()=>ipcRenderer.invoke('file:input'),chooseOutput:()=>ipcRenderer.invoke('file:output'), reveal:()=>ipcRenderer.invoke('file:reveal'),
  start:settings=>ipcRenderer.invoke('job:start',settings),cancel:()=>ipcRenderer.invoke('job:cancel'),
  onEvent:callback=>{const listener=(_e,data)=>callback(data);ipcRenderer.on('job:event',listener);return ()=>ipcRenderer.removeListener('job:event',listener);}
});
