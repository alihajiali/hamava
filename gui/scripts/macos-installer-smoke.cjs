'use strict';
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {spawnSync}=require('node:child_process');
if(process.platform!=='darwin')throw Error('macOS installer test requires macOS');
const arch=process.env.HAMAVA_TARGET_ARCH||process.arch;
const dmg=`Hamava-${require('../package.json').version}-macos-${arch}.dmg`;
if(!fs.existsSync(path.join('dist',dmg)))throw Error('macOS installer not found: '+dmg);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hamava-install-')),mount=path.join(temp,'volume'),installed=path.join(temp,'Applications','Hamava.app');let mounted=false;
function run(file,args){const result=spawnSync(file,args,{encoding:'utf8',timeout:120000});if(result.stdout)console.log(result.stdout);if(result.stderr)console.error(result.stderr);if(result.status!==0)throw Error(result.error?.message||file+' failed: '+result.status);}
try{
  fs.mkdirSync(mount);fs.mkdirSync(path.dirname(installed));
  run('/usr/bin/hdiutil',['attach','-readonly','-nobrowse','-mountpoint',mount,path.resolve('dist',dmg)]);mounted=true;
  run('/usr/bin/ditto',[path.join(mount,'Hamava.app'),installed]);
  run(process.execPath,[path.join(__dirname,'packaged-smoke.cjs'),installed]);
  console.log('Installed macOS DMG application: OK');
}finally{
  if(mounted)run('/usr/bin/hdiutil',['detach',mount]);
  fs.rmSync(temp,{recursive:true,force:true});
}
