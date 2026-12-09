const {app, BrowserWindow, ipcMain, dialog, safeStorage, shell} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {utilityProcess,session}=require('electron');
const startupSmoke=app.isPackaged&&process.env.HAMAVA_PACKAGED_SMOKE==='1';
if(startupSmoke)app.setPath('userData',require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(),'hamava-startup-')));
const {t,preferences:normalizePreferences}=require('./i18n.js');
const {normalizeProxy,applyProxy,encodeProxy}=require('./engine/proxy.cjs');
let proxySettings={enabled:false,url:''},proxySaving=false;
const proxyFile=()=>path.join(app.getPath('userData'),'proxy.json');
const proxySecretFile=()=>path.join(app.getPath('userData'),'proxy.bin');
let uiPreferences=normalizePreferences({}),preferencesWrite=Promise.resolve();
const T=(key,vars)=>t(uiPreferences.locale,key,vars);
const preferencesFile=()=>path.join(app.getPath('userData'),'ui-preferences.json');
let win, job, input, output, consentAudio, lastOutput, canceled = false, starting = false;
const page = pathToFileURL(path.join(__dirname, 'index.html')).href;
const secretFile = () => path.join(app.getPath('userData'), 'api-key.bin');
async function readKey() {
  try { return safeStorage.decryptString(await fs.readFile(secretFile())); }
  catch { return ''; }
}
function send(event) { if (win && !win.isDestroyed()) win.webContents.send('job:event', event); }
function handle(name, fn) { ipcMain.handle(name, (event, ...args) => {
  if (event.sender !== win.webContents || event.senderFrame.url !== page) throw Error('Unauthorized');
  return fn(...args);
}); }
app.whenReady().then(async () => {
  try{uiPreferences=normalizePreferences(JSON.parse(await fs.readFile(preferencesFile(),'utf8')));}catch{}
  try{proxySettings=normalizeProxy(JSON.parse(safeStorage.decryptString(await fs.readFile(proxySecretFile()))));}
  catch{try{proxySettings=normalizeProxy(JSON.parse(await fs.readFile(proxyFile(),'utf8')));}catch{}}
  await applyProxy(session.defaultSession,proxySettings);

  win = new BrowserWindow({width:1100, height:780, minWidth:880, minHeight:640, backgroundColor:uiPreferences.theme==='light'?'#f3f1e8':'#10191e', title:'Hamava | Dubbing Studio', webPreferences:{preload:path.join(__dirname,'preload.cjs'), contextIsolation:true, nodeIntegration:false, sandbox:true}});
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w,_p,cb) => cb(false));
  handle('settings:status', async () => ({hasKey:!!await readKey(),preferences:uiPreferences,proxy:proxySettings}));
  handle('settings:proxy',async value=>{
    if(job||starting||proxySaving)throw Error(T('proxyBusy'));
    const next=normalizeProxy(value);proxySaving=true;
    try{
      const encrypted=encodeProxy(next,safeStorage);
      await applyProxy(session.defaultSession,next);
      await fs.mkdir(app.getPath('userData'),{recursive:true});
      await fs.writeFile(proxySecretFile()+'.partial',encrypted,{mode:0o600});
      await fs.rename(proxySecretFile()+'.partial',proxySecretFile());await fs.rm(proxyFile(),{force:true});proxySettings=next;return next;
    }catch(error){await applyProxy(session.defaultSession,proxySettings);throw error;}
    finally{proxySaving=false;}
  });
  handle('settings:preferences', async value=>{
    const next=normalizePreferences(value);uiPreferences=next;preferencesFlushed=false;
    win.setBackgroundColor(next.theme==='light'?'#f3f1e8':'#10191e');
    preferencesWrite=preferencesWrite.catch(()=>{}).then(async()=>{await fs.mkdir(app.getPath('userData'),{recursive:true});await fs.writeFile(preferencesFile()+'.partial',JSON.stringify(next),{mode:0o600});await fs.rename(preferencesFile()+'.partial',preferencesFile());});
    await preferencesWrite;return next;
  });
  handle('settings:key', async key => {
    if (typeof key !== 'string' || key.trim().length < 10 || key.length > 512) throw Error(T('invalidKey'));
    if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) throw Error(T('secureStorage'));
    await fs.mkdir(app.getPath('userData'), {recursive:true});
    await fs.writeFile(secretFile(), safeStorage.encryptString(key.trim()), {mode:0o600});
  });
  handle('settings:delete', async () => {await fs.rm(secretFile(),{force:true});});
  handle('file:input', async () => {
    const r = await dialog.showOpenDialog(win,{properties:['openFile'], filters:[{name:T('source'),extensions:['mp4','mkv','mov','webm','avi','m4v']}]});
    if (r.canceled) return null;
    input=r.filePaths[0]; output=null;
    const stat=await fs.stat(input); return {name:path.basename(input),path:input,size:stat.size};
  });
  handle('file:output', async () => {
    const r=await dialog.showSaveDialog(win,{defaultPath: input ? path.join(path.dirname(input),path.parse(input).name+'.dubbed.mp4') : 'dubbed.mp4',filters:[{name:'MP4',extensions:['mp4']}]});
    if(r.canceled) return null;
    output=r.filePath.endsWith('.mp4') ? r.filePath : r.filePath+'.mp4'; return output;
  });
  handle('file:consent', async () => {
    const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:T('pickConsent'),extensions:['wav','mp3','m4a','ogg','flac','webm']}]});
    if(r.canceled)return null;
    const stat=await fs.stat(r.filePaths[0]);if(stat.size>25*1024*1024)throw Error(T('consentSize'));
    consentAudio=r.filePaths[0];return {name:path.basename(consentAudio)};
  });
  handle('file:reveal', () => {if(lastOutput) shell.showItemInFolder(lastOutput);});
  handle('job:cancel', () => {if(job){canceled=true;job.postMessage('cancel');}});
  handle('job:start', async settings => {
    if(job||starting||proxySaving) throw Error(T('jobBusy'));
    starting=true;
    try {
    if(!input) throw Error(T('inputRequired'));
    if(!settings || !['live','tts'].includes(settings.mode)) throw Error(T('invalidMode'));
    for(const [key,min,max] of [['chunk_duration_sec',30,1800],['original_volume',0,1],['max_speedup',1,2]])
      if(!Number.isFinite(settings[key]) || settings[key]<min || settings[key]>max) throw Error(T('invalidValue',{key}));
    if(!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(settings.language_code)) throw Error(T('invalidCode'));
    if(!['auto','prebuilt','replicate'].includes(settings.voice_mode))throw Error(T('invalidVoice'));
    if(settings.voice_mode==='replicate'){
      if(settings.mode!=='tts')throw Error(T('replicateTts'));
      if(!consentAudio&&!settings.preview)throw Error(T('consentRequired'));
      if(!Number.isFinite(settings.voice_sample_start)||settings.voice_sample_start<0)throw Error(T('sampleStartInvalid'));
      if(!Number.isFinite(settings.voice_sample_duration)||settings.voice_sample_duration<10||settings.voice_sample_duration>30)throw Error(T('sampleDurationInvalid'));
    }
    const api_key=await readKey(); if(!api_key && !settings.preview) throw Error(T('keyRequired'));
    const dest=output || path.join(path.dirname(input),path.parse(input).name+'.'+settings.language_code.split('-')[0]+'.mp4');
    if(path.resolve(dest)===path.resolve(input)) throw Error(T('sameOutput'));
    if(!settings.preview){try {await fs.access(dest); const answer=await dialog.showMessageBox(win,{type:'question',buttons:[T('cancel'),T('replace')],defaultId:0,cancelId:0,message:T('overwrite')}); if(answer.response!==1) return {skipped:true};} catch(e){if(e.code!=='ENOENT') throw e;}}
    const allowed=['mode','target_language','language_code','voice','student_voice','course_topic','live_model','understanding_model','tts_model','live_thinking_level','video_resolution','chunk_duration_sec','original_volume','max_speedup','export_srt','export_notes','live_send_video_frames','condense_overflow','keep_english_terms','design_voice_prompt','voice_mode','voice_sample_start','voice_sample_duration'];
    const config=Object.fromEntries(allowed.filter(k=>settings[k]!==undefined).map(k=>[k,settings[k]]));
    for(const v of Object.values(config)) if(typeof v==='string' && v.length>2000) throw Error(T('tooLong'));
    config.input_video=input; config.output_video=dest;
    config.workdir=path.join(app.getPath('userData'),'jobs',path.parse(input).name);
    config.api_key=api_key; config.preview=!!settings.preview;
    config.network_proxy=proxySettings;
    if(config.voice_mode==='replicate'&&!settings.preview)config.consent_audio=consentAudio;
    if(settings.preview)config.voice_mode='prebuilt';
    canceled=false;
    job=utilityProcess.fork(path.join(__dirname,'engine','worker.cjs'),[],{serviceName:'Hamava Dubbing Engine',stdio:'pipe',session:session.defaultSession});
    job.postMessage({type:'start',config});
    job.stderr?.on('data',chunk=>send({type:'log',message:chunk.toString().split(api_key||'\0').join('[REDACTED]')}));
    job.on('message', event=>{if(event.type==='done'&&event.output)lastOutput=event.output;send(event);});
    job.on('error', e=>send({type:'error',message:(e.message||T('engineError')).split(api_key||'\0').join('[REDACTED]')}));
    job.on('exit',code=>{job=null;send({type:'exit',code,canceled});});
    return {started:true};
    } finally {starting=false;}
  });
  win.on('close',e=>{if(job||starting){e.preventDefault();dialog.showMessageBox(win,{message:T('stopFirst'),buttons:[T('okay')]});}});
  if(startupSmoke){
    const timer=setTimeout(()=>{console.error('Packaged GUI startup timed out');app.exit(1);},20000);
    win.webContents.on('render-process-gone',(_event,details)=>{console.error('Packaged renderer exited: '+details.reason);app.exit(1);});
    try{
      await win.loadFile(path.join(__dirname,'index.html'));
      await win.webContents.executeJavaScript(`(async()=>{await document.fonts.ready;await new Promise(r=>setTimeout(r,300));if(!window.studio||!document.getElementById('start')||!document.getElementById('networkPanel'))throw Error('Packaged UI or preload failed');const state=await window.studio.status();if(!state.preferences)throw Error('Packaged IPC failed');})()`);
      console.log('Packaged GUI, preload and IPC: OK');clearTimeout(timer);
      await fs.rm(app.getPath('userData'),{recursive:true,force:true});app.exit(0);
    }catch(error){console.error(error);clearTimeout(timer);await fs.rm(app.getPath('userData'),{recursive:true,force:true});app.exit(1);}
  }else win.loadFile(path.join(__dirname,'index.html'));
});
let preferencesFlushed=false;
app.on('before-quit',event=>{if(!preferencesFlushed){event.preventDefault();preferencesWrite.catch(()=>{}).finally(()=>{preferencesFlushed=true;app.quit();});}});
app.on('window-all-closed',()=>app.quit());
