'use strict';
const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path');const fs=require('node:fs/promises');const syncFs=require('node:fs');const os=require('node:os');
const headlessCI=!!process.env.CI;
const captureScreenshots=!headlessCI||!!process.env.DUB_SCREENSHOT;
// Linux CI has no reliable GPU/Viz surface. Keep DOM/layout checks, use CPU rendering, and capture only when requested.
if(headlessCI){app.disableHardwareAcceleration();if(process.platform==='linux')app.commandLine.appendSwitch('disable-dev-shm-usage');}
const userData=syncFs.mkdtempSync(path.join(os.tmpdir(),'hamava-ui-'));app.setPath('userData',userData);
let preferences={locale:'en',theme:'dark'};app.on('window-all-closed',()=>{});
let proxy={enabled:false,url:''};
app.whenReady().then(async()=>{
  const win=new BrowserWindow({width:Number(process.env.DUB_UI_WIDTH)||1100,height:Number(process.env.DUB_UI_HEIGHT)||780,show:false,webPreferences:{preload:path.resolve(__dirname,'../preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false,offscreen:captureScreenshots}});
  ipcMain.handle('settings:status',()=>({hasKey:true,preferences,proxy}));ipcMain.handle('settings:preferences',(_e,p)=>{preferences=p;return p;});
  ipcMain.handle('settings:proxy',(_e,p)=>{proxy=require('../engine/proxy.cjs').normalizeProxy(p);return proxy;});
  ipcMain.handle('file:input',()=>({name:'lecture.mp4',path:'/demo/lecture.mp4',size:24*1048576}));ipcMain.handle('file:consent',()=>({name:'consent.wav'}));ipcMain.handle('job:start',()=>({started:true}));
  const errors=[];win.webContents.on('console-message',(details,...args)=>{if(details.level==='error'){errors.push(details.message);console.error('Renderer: '+details.message);}else if(args[0]===3){errors.push(args[1]);console.error(args[1]);}});
  const evaluate=async code=>{const result=await win.webContents.executeJavaScript('(async()=>{try{return await ('+code+');}catch(e){return {__testError:e.message,stack:e.stack};}})()');if(result?.__testError)throw Error(result.__testError+'\n'+result.stack);return result;};
  const wait=()=>new Promise(resolve=>setTimeout(resolve,70));
  async function checkLayout(context){return evaluate(`(()=>{
    const issues=[];
    for(const el of [document.documentElement,document.body,document.querySelector('main'),...document.querySelectorAll('.workspace,.editor,.right-panel,.settings-card,.output-card,.status-card,dialog[open],dialog[open] .dialog-content,dialog[open] pre')]){
      if((el.id!=='logs'&&el.scrollHeight>el.clientHeight+2)||el.scrollWidth>el.clientWidth+2)issues.push({element:el.id||el.className||el.tagName,scroll:[el.scrollWidth,el.scrollHeight],client:[el.clientWidth,el.clientHeight]});
    }
    if(issues.length)throw Error(${JSON.stringify(context)}+': '+JSON.stringify(issues));
    return {width:innerWidth,height:innerHeight,locale:document.documentElement.lang,theme:document.documentElement.dataset.theme};
  })()`);}
  try{
    await win.loadFile(path.resolve(__dirname,'../index.html'));await evaluate('document.fonts.ready.then(()=>true)');await wait();
    await evaluate(`(()=>{if(document.documentElement.lang!=='en'||document.documentElement.dir!=='ltr'||document.documentElement.dataset.theme!=='dark')throw Error('Defaults must be English / LTR / dark');if(!document.getElementById('start').disabled)throw Error('Start must require a file');if(document.querySelector('dialog[open]'))throw Error('No initial dialog when key exists');})()`);
    const layouts=[];
    for(const locale of ['en','fa'])for(const theme of ['dark','light']){
      await evaluate(`(()=>{const lang=document.getElementById('uiLanguage');lang.value=${JSON.stringify(locale)};lang.dispatchEvent(new Event('change'));if(document.documentElement.dataset.theme!==${JSON.stringify(theme)})document.getElementById('themeToggle').click();})()`);await evaluate('document.fonts.ready.then(()=>true)');await wait();
      await evaluate(`(()=>{if(document.documentElement.lang!==${JSON.stringify(locale)}||document.documentElement.dir!==${JSON.stringify(locale==='fa'?'rtl':'ltr')})throw Error('Locale direction');const font=${JSON.stringify(locale==='fa'?'Estedad':'Inter')};if(![...document.fonts].some(f=>f.family===font&&f.status==='loaded'))throw Error('Font must load: '+font);for(const el of document.querySelectorAll('[data-i18n]'))if(el.textContent!==window.HamavaI18n.t(${JSON.stringify(locale)},el.dataset.i18n))throw Error('Untranslated '+el.dataset.i18n);})()`);
      layouts.push(await checkLayout(locale+'/'+theme+' main'));
      for(const mode of ['live','tts']){
        await evaluate(`document.querySelector('[data-mode="${mode}"]').click()`);
        for(const voice of ['auto','prebuilt','replicate']){
          if(mode==='live'&&voice==='replicate')continue;
          await evaluate(`(()=>{const el=document.getElementById('voiceMode');el.value='${voice}';el.dispatchEvent(new Event('change'));})()`);await checkLayout(locale+'/'+theme+'/'+mode+'/'+voice);
          await evaluate(`document.querySelectorAll('dialog[open]').forEach(d=>d.close())`);
        }
      }
      await evaluate(`(()=>{document.getElementById('voiceMode').value='prebuilt';document.getElementById('voiceMode').dispatchEvent(new Event('change'));document.getElementById('language').value='custom';document.getElementById('language').dispatchEvent(new Event('change'));})()`);await checkLayout(locale+'/'+theme+' custom language');
      await evaluate(`document.getElementById('openAdvanced').click()`);
      for(const tab of ['models','timing','delivery','network']){await evaluate(`document.querySelector('[data-settings-tab="${tab}"]').click()`);await checkLayout(locale+'/'+theme+'/'+tab);}
      await evaluate(`(async()=>{document.getElementById('proxyEnabled').checked=true;document.getElementById('proxyUrl').value='http://sample:secret@127.0.0.1:8080';await document.getElementById('saveProxy').onclick();if(document.getElementById('proxyPassword').type!=='password'||document.getElementById('proxyPassword').value!=='secret'||document.getElementById('proxyUrl').value.includes('@'))throw Error('Proxy credentials must be split and masked');if(!document.getElementById('proxyStatus').textContent)throw Error('Proxy save feedback missing');})()`);await checkLayout(locale+'/'+theme+'/saved proxy');
      await evaluate(`(()=>{document.getElementById('advancedDialog').close();document.getElementById('keySettings').click();})()`);await checkLayout(locale+'/'+theme+'/key');await evaluate(`document.getElementById('keyDialog').close()`);
      await evaluate(`(()=>{document.getElementById('language').value='Persian|fa-IR';document.getElementById('language').dispatchEvent(new Event('change'));document.getElementById('voiceMode').value='auto';document.getElementById('voiceMode').dispatchEvent(new Event('change'));})()`);
    }
    await win.loadFile(path.resolve(__dirname,'../index.html'));await evaluate('document.fonts.ready.then(()=>true)');await wait();await evaluate(`(()=>{if(document.documentElement.lang!=='fa'||document.documentElement.dataset.theme!=='light')throw Error('Preferences must survive reload');})()`);
    await evaluate(`(async()=>{if(!document.getElementById('proxyEnabled').checked||document.getElementById('proxyUrl').value!=='http://127.0.0.1:8080'||document.getElementById('proxyUsername').value!=='sample'||document.getElementById('proxyPassword').value!=='secret')throw Error('Proxy must survive reload');await document.getElementById('pickVideo').onclick();if(document.getElementById('start').disabled)throw Error('Selecting a file must enable start');await document.getElementById('start').onclick();if(!document.getElementById('start').hidden||document.getElementById('cancel').hidden)throw Error('Stop must replace start');if(!document.getElementById('pickVideo').disabled||!document.getElementById('saveProxy').disabled)throw Error('Input and proxy locked during processing');})()`);
    for(let i=0;i<35;i++)win.webContents.send('job:event',{type:'log',message:'Line '+i+' '+('long diagnostic '.repeat(8))});
    win.webContents.send('job:event',{type:'exit',code:0,canceled:true});await wait();
    win.webContents.send('job:event',{type:'done',output:'/demo/lecture.fa.mp4'});await wait();await checkLayout('completed output');
    await evaluate(`document.getElementById('showLogs').click()`);await wait();await checkLayout('continuous scrollable logs');
    await evaluate(`(()=>{const el=document.getElementById('logs');if(!el.textContent.includes('Line 0')||!el.textContent.includes('Line 34'))throw Error('All log lines must be shown');if(el.scrollHeight<=el.clientHeight)throw Error('Logs must scroll');if(el.scrollHeight-el.scrollTop-el.clientHeight>2)throw Error('Logs must follow latest');el.scrollTop=0;el.dispatchEvent(new Event('scroll'));})()`);
    win.webContents.send('job:event',{type:'log',message:'New line while reading history'});await wait();
    await evaluate(`(()=>{const el=document.getElementById('logs');if(el.scrollTop!==0)throw Error('Reading position must be preserved');document.getElementById('logsLatest').click();if(el.scrollHeight-el.scrollTop-el.clientHeight>2)throw Error('Latest must scroll to bottom');document.getElementById('logsDialog').close();})()`);
    const locale=process.env.DUB_UI_LOCALE||'en',theme=process.env.DUB_UI_THEME||'dark';
    await evaluate(`(()=>{document.getElementById('uiLanguage').value='${locale}';document.getElementById('uiLanguage').dispatchEvent(new Event('change'));if(document.documentElement.dataset.theme!=='${theme}')document.getElementById('themeToggle').click();})()`);await evaluate('document.fonts.ready.then(()=>true)');await wait();
    if(process.env.DUB_UI_STATE==='dialog')await evaluate("document.getElementById('keySettings').click()");if(process.env.DUB_UI_STATE==='advanced')await evaluate("document.getElementById('openAdvanced').click()");
    await wait();await checkLayout('final');if(captureScreenshots){const shot=await win.webContents.capturePage();await fs.writeFile(process.env.DUB_SCREENSHOT||'/tmp/hamava-bilingual.png',shot.toPNG());}console.log(JSON.stringify({layouts,errors}));if(errors.length)process.exitCode=1;
  }catch(error){console.error(error);if(captureScreenshots){try{const shot=await win.webContents.capturePage();await fs.writeFile('/tmp/hamava-ui-failure.png',shot.toPNG());}catch{}}process.exitCode=1;}
  finally{const code=process.exitCode||0;win.destroy();await fs.rm(userData,{recursive:true,force:true}).catch(()=>{});app.exit(code);}
});
