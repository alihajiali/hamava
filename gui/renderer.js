'use strict';
const $=id=>document.getElementById(id);
const {t,preferences:normalizePreferences}=window.HamavaI18n;
let preferences=normalizePreferences({locale:document.documentElement.lang,theme:document.documentElement.dataset.theme});
let mode='live',busy=false,hasFile=false,hasKey=null,hasConsent=false,selectedFile=null,selectedOutput='',selectedConsent='';
let state={status:'ready',detail:'chooseFirst',vars:{}},logs='',logPage=-1,logPages=[''],toastTimer;
const tr=(key,vars)=>t(preferences.locale,key,vars);
const number=value=>Number(value).toLocaleString(preferences.locale==='fa'?'fa-IR':'en-US');
function status(status,detail,vars={},raw=false){state={status,detail,vars,raw};renderStatus();}
function renderStatus(){$('status').textContent=tr(state.status,state.vars);$('statusDetail').textContent=state.raw?state.detail:tr(state.detail,state.vars);$('statusDetail').title=$('statusDetail').textContent;}
function error(error){clearTimeout(toastTimer);$('toast').textContent=String(error.message||error).replace(/^Error invoking remote method '[^']+': Error: /,'');$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,7000);}
async function attempt(fn){try{return await fn();}catch(e){error(e);}}
function applyPreferences(next,persist=false){
  preferences=normalizePreferences(next);const root=document.documentElement;root.lang=preferences.locale;root.dir=preferences.locale==='fa'?'rtl':'ltr';root.dataset.theme=preferences.theme;
  document.title=preferences.locale==='fa'?'هم‌آوا | استودیوی دوبله':'Hamava | Dubbing Studio';
  document.querySelectorAll('[data-i18n]').forEach(el=>el.textContent=tr(el.dataset.i18n));
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el=>el.placeholder=tr(el.dataset.i18nPlaceholder));
  document.querySelectorAll('[data-i18n-title]').forEach(el=>el.title=tr(el.dataset.i18nTitle));
  document.querySelectorAll('[data-i18n-aria]').forEach(el=>el.setAttribute('aria-label',tr(el.dataset.i18nAria)));
  document.querySelectorAll('[data-number]').forEach(el=>el.textContent=number(el.dataset.number));
  $('uiLanguage').value=preferences.locale;$('uiLanguage').setAttribute('aria-label',tr('interfaceLanguage'));
  const nextTheme=preferences.theme==='dark'?'light':'dark';$('themeText').textContent=tr(nextTheme);$('themeIcon').textContent=nextTheme==='light'?'☀':'☾';$('themeToggle').setAttribute('aria-label',tr('theme')+': '+tr(nextTheme));$('themeToggle').title=tr(nextTheme);
  if(!selectedFile){$('fileName').textContent=tr('pickVideo');$('fileMeta').textContent=tr('formats');}
  else{$('fileName').textContent=selectedFile.name;$('fileMeta').textContent=number((selectedFile.size/1048576).toFixed(1))+' MB · '+selectedFile.path;}
  $('outputPath').textContent=selectedOutput||tr('besideSource');$('outputPath').title=$('outputPath').textContent;
  $('consentName').textContent=selectedConsent||tr('noConsent');$('volumeValue').textContent=number($('volume').value)+(preferences.locale==='fa'?'٪':'%');
  connection();updateSummary();renderStatus();renderLogs();
  if(persist){try{localStorage.setItem('hamava.ui',JSON.stringify(preferences));}catch{}if(window.studio?.preferences)attempt(()=>window.studio.preferences(preferences));}
}
$('uiLanguage').onchange=()=>applyPreferences({...preferences,locale:$('uiLanguage').value},true);
$('themeToggle').onclick=()=>applyPreferences({...preferences,theme:preferences.theme==='dark'?'light':'dark'},true);
function openDialog(id){const dialog=$(id);if(dialog.open)return;document.querySelectorAll('dialog[open]').forEach(d=>d.close());dialog.showModal();if(id==='logsDialog'){renderLogs();requestAnimationFrame(renderLogs);}}
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>button.closest('dialog').close());
function settingsTab(name,focus=false){document.querySelectorAll('[data-settings-tab]').forEach(tab=>{const selected=tab.dataset.settingsTab===name;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;if(selected&&focus)tab.focus();});document.querySelectorAll('[data-settings-panel]').forEach(panel=>panel.hidden=panel.dataset.settingsPanel!==name);}
document.querySelectorAll('[data-settings-tab]').forEach((tab,index,tabs)=>{tab.onclick=()=>settingsTab(tab.dataset.settingsTab);tab.onkeydown=event=>{let step;if(event.key==='ArrowRight')step=preferences.locale==='fa'?-1:1;if(event.key==='ArrowLeft')step=preferences.locale==='fa'?1:-1;if(step){event.preventDefault();settingsTab(tabs[(index+step+tabs.length)%tabs.length].dataset.settingsTab,true);}if(event.key==='Home'||event.key==='End'){event.preventDefault();settingsTab(tabs[event.key==='Home'?0:tabs.length-1].dataset.settingsTab,true);}};});
$('openAdvanced').onclick=()=>openDialog('advancedDialog');$('openManual').onclick=()=>{settingsTab('delivery');openDialog('advancedDialog');};$('openVoice').onclick=()=>openDialog('voiceDialog');
function showProxy(value){$('proxyEnabled').checked=!!value.enabled;$('proxyUrl').value=value.url||'';$('proxyUsername').value=value.username||'';$('proxyPassword').value=value.password||'';}
$('proxyEnabled').onchange=()=>{$('proxyStatus').textContent='';};
$('proxyUrl').oninput=()=>{$('proxyStatus').textContent='';};
$('saveProxy').onclick=()=>attempt(async()=>{
  $('saveProxy').disabled=true;$('proxyStatus').textContent='';
  try{showProxy(await window.studio.saveProxy({enabled:$('proxyEnabled').checked,url:$('proxyUrl').value,username:$('proxyUsername').value,password:$('proxyPassword').value}));$('proxyStatus').textContent=tr('proxySaved');}
  finally{$('saveProxy').disabled=busy;}
});
function language(){return $('language').value==='custom'?[$('customLanguage').value.trim(),$('customCode').value.trim()]:$('language').value.split('|');}
function selectMode(next){mode=next;if(mode==='live'&&$('voiceMode').value==='replicate')$('voiceMode').value='prebuilt';document.querySelectorAll('[data-mode]').forEach(b=>{b.classList.toggle('selected',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode));});document.querySelectorAll('.live-only').forEach(e=>e.hidden=mode!=='live');document.querySelectorAll('.tts-only').forEach(e=>e.hidden=mode!=='tts');updateVoice();updateSummary();}
function updateVoice(){const replicate=$('voiceMode').value==='replicate',auto=$('voiceMode').value==='auto';$('autoVoiceHelp').hidden=!auto;$('voiceLabel').hidden=auto||replicate;$('voiceReference').hidden=!replicate;$('openVoice').hidden=!replicate;$('openManual').hidden=$('voiceMode').value!=='prebuilt';$('voice').disabled=replicate||auto||busy;$('designVoice').disabled=replicate||auto||busy;$('studentVoice').disabled=replicate||auto||busy;}
function updateSummary(){$('summaryLanguage').textContent=$('language').value==='custom'?$('customLanguage').value||tr('customLanguage'):tr($('language').value.split('|')[0]);$('summaryMode').textContent=mode==='live'?'Gemini Live':'Studio TTS';$('summaryVoice').textContent=$('voiceMode').value==='auto'?tr('summaryAuto'):$('voiceMode').value==='replicate'?tr('summaryReplicate'):$('voice').value;}
function syncActions(){$('start').disabled=busy||!hasFile;$('preview').disabled=busy||!hasFile;$('pickOutput').disabled=busy||!hasFile;}
function setBusy(value){busy=value;document.querySelectorAll('.editor input,.editor select,.editor button,.settings-dialog input,.settings-dialog select,.voice-dialog input,#saveProxy,#pickConsent,#pickOutput,#start,#preview').forEach(el=>el.disabled=value);$('cancel').hidden=!value;$('activity').hidden=!value;$('start').hidden=value;$('preview').hidden=value;document.body.dataset.busy=String(value);updateVoice();syncActions();}
function showLogs(){openDialog('logsDialog');}
function splitLog(text,columns,rows){const lines=[];for(const line of text.split('\n')){const chars=Array.from(line);if(!chars.length)lines.push('');for(let offset=0;offset<chars.length;offset+=columns)lines.push(chars.slice(offset,offset+columns).join(''));}const pages=[];for(let i=0;i<lines.length;i+=rows)pages.push(lines.slice(i,i+rows).join('\n'));return pages.length?pages:[''];}
function renderLogs(){const el=$('logs'),style=getComputedStyle(el);const canvas=document.createElement('canvas'),context=canvas.getContext('2d');context.font=style.font;const glyph=Math.max(context.measureText('M').width,context.measureText('گ').width,8);const columns=Math.max(24,Math.floor(((el.clientWidth||620)-28)/glyph));const rows=Math.max(4,Math.floor(((el.clientHeight||230)-24)/(parseFloat(style.lineHeight)||18)));logPages=splitLog(logs||tr('noLogs'),columns,rows);const page=logPage<0?logPages.length-1:Math.min(logPage,logPages.length-1);if(logPage>=0)logPage=page;$('logs').textContent=logPages[page];$('logsPage').textContent=tr('page',{current:number(page+1),total:number(logPages.length)});$('logsPrev').disabled=page===0;$('logsNext').disabled=page===logPages.length-1;}
function log(text){logs=(logs?logs+'\n':'')+text;logs=logs.slice(-60000);renderLogs();}
$('logsPrev').onclick=()=>{renderLogs();logPage=Math.max(0,(logPage<0?logPages.length-1:logPage)-1);renderLogs();};$('logsNext').onclick=()=>{renderLogs();logPage=Math.min(logPages.length-1,(logPage<0?logPages.length-1:logPage)+1);renderLogs();};$('logsLatest').onclick=()=>{logPage=-1;renderLogs();};$('clearLogs').onclick=()=>{logs='';logPage=-1;renderLogs();};window.addEventListener('resize',renderLogs);
function openKey(){$('keyError').textContent='';openDialog('keyDialog');$('apiKey').focus();}
function connection(){$('connection').textContent=hasKey===null?tr('checking'):hasKey?'● '+tr('keySaved'):'○ '+tr('keyMissing');}
$('keySettings').onclick=openKey;$('closeKey').onclick=()=>$('keyDialog').close();
$('keyForm').onsubmit=async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;try{await window.studio.saveKey($('apiKey').value);$('apiKey').value='';hasKey=true;connection();$('keyDialog').close();}catch(e){$('keyError').textContent=e.message;}finally{button.disabled=false;}};
$('deleteKey').onclick=()=>attempt(async()=>{await window.studio.deleteKey();hasKey=false;connection();$('apiKey').value='';$('keyError').textContent=tr('keyDeleted');});
$('pickVideo').onclick=()=>attempt(async()=>{const file=await window.studio.chooseInput();if(!file)return;selectedFile=file;selectedOutput='';hasFile=true;$('fileName').textContent=file.name;$('fileMeta').textContent=number((file.size/1048576).toFixed(1))+' MB · '+file.path;$('fileName').title=file.name;$('fileMeta').title=file.path;$('outputPath').textContent=tr('besideSource');$('outputPath').title=tr('besideSource');$('reveal').hidden=true;syncActions();});
$('pickOutput').onclick=()=>attempt(async()=>{const path=await window.studio.chooseOutput();if(path){selectedOutput=path;$('outputPath').textContent=path;$('outputPath').title=path;}});$('reveal').onclick=()=>attempt(()=>window.studio.reveal());
document.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>selectMode(button.dataset.mode));
$('voiceMode').onchange=()=>{if($('voiceMode').value==='replicate'){selectMode('tts');openDialog('voiceDialog');}else{updateVoice();updateSummary();}};
$('pickConsent').onclick=()=>attempt(async()=>{const file=await window.studio.chooseConsent();if(file){hasConsent=true;selectedConsent=file.name;$('consentName').textContent=file.name;}});
$('language').onchange=()=>{document.querySelectorAll('.custom-language').forEach(el=>el.hidden=$('language').value!=='custom');updateSummary();};$('customLanguage').oninput=updateSummary;$('voice').oninput=updateSummary;$('volume').oninput=()=>$('volumeValue').textContent=number($('volume').value)+(preferences.locale==='fa'?'٪':'%');$('showLogs').onclick=showLogs;$('statusLogs').onclick=showLogs;
async function run(preview){
  if(busy)return;if(!hasFile)throw Error(tr('inputRequired'));if(!hasKey&&!preview){openKey();return;}
  const [target_language,language_code]=language();if(!target_language||!language_code)throw Error(tr('languageRequired'));
  if(!preview&&$('voiceMode').value==='replicate'&&!hasConsent){openDialog('voiceDialog');return;}
  if(!preview&&$('voiceMode').value==='prebuilt'&&!$('voice').value.trim())throw Error(tr('voiceRequired'));
  for(const id of ['chunk','speed',...($('voiceMode').value==='replicate'?['sampleStart','sampleDuration']:[])])if(!$(id).checkValidity()){if(id==='chunk'||id==='speed'){settingsTab('timing');openDialog('advancedDialog');}else openDialog('voiceDialog');$(id).reportValidity();return;}
  document.querySelectorAll('dialog[open]').forEach(d=>d.close());if(preview)showLogs();setBusy(true);status(preview?'previewing':'dubbing','preparing');logs='';logPage=-1;renderLogs();$('reveal').hidden=true;
  try{const result=await window.studio.start({preview,mode,voice_mode:$('voiceMode').value,voice_sample_start:Number($('sampleStart').value),voice_sample_duration:Number($('sampleDuration').value),target_language,language_code,voice:$('voice').value.trim(),student_voice:$('studentVoice').value.trim(),course_topic:$('topic').value,live_model:$('liveModel').value.trim(),understanding_model:$('understandingModel').value.trim(),tts_model:$('ttsModel').value.trim(),live_thinking_level:$('thinking').value,video_resolution:$('resolution').value,design_voice_prompt:mode==='tts'&&$('voiceMode').value==='prebuilt'?$('designVoice').value.trim()||null:null,chunk_duration_sec:Number($('chunk').value)*60,original_volume:Number($('volume').value)/100,max_speedup:Number($('speed').value),export_srt:$('srt').checked,export_notes:$('notes').checked,live_send_video_frames:$('frames').checked,condense_overflow:$('condense').checked,keep_english_terms:$('terms').checked});if(result.skipped){setBusy(false);status('ready','overwriteCanceled');}}
  catch(e){setBusy(false);status('startFailed',e.message,{},true);throw e;}
}
$('start').onclick=()=>attempt(()=>run(false));$('preview').onclick=()=>attempt(()=>run(true));$('cancel').onclick=()=>attempt(async()=>{await window.studio.cancel();status('stopping','resumeHint');});
applyPreferences(preferences);updateVoice();syncActions();
if(window.studio){window.studio.onEvent(event=>{
  if(event.type==='log'){log(event.message);const match=event.message.match(/=== Chunk (\d+)\/(\d+)/);if(match)status('dubbing','chunkProgress',{current:number(match[1]),total:number(match[2])});}
  if(event.type==='error'){log('ERROR: '+event.message);status('processingFailed','diagnosticHint');showLogs();}
  if(event.type==='done'){if(event.preview)status('planReady','planHint');else status('dubReady',event.output,{},true);$('reveal').hidden=!!event.preview;}
  if(event.type==='exit'){setBusy(false);if(event.canceled)status('stopped','resumeHint');else if(event.code!==0){status('processingFailed','diagnosticHint');log(tr('diagnosticHint'));showLogs();}}
});attempt(async()=>{const result=await window.studio.status();hasKey=result.hasKey;if(result.preferences)applyPreferences(result.preferences);if(result.proxy)showProxy(result.proxy);connection();if(!hasKey)openKey();});}
else{$('connection').textContent=tr('browserPreview');}
