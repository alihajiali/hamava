'use strict';
const fs=require('node:fs');const {spawnSync}=require('node:child_process');
try{
  const {binaries}=require('../engine/media.cjs');
  for(const [name,file] of Object.entries(binaries())){
    fs.accessSync(file,fs.constants.X_OK);
    const result=spawnSync(file,['-version'],{encoding:'utf8'});
    if(result.status!==0)throw Error(`${name} is not executable for ${process.platform}/${process.arch}: ${result.stderr||result.error||result.signal}`);
    console.log(result.stdout.split('\n')[0]);
  }
}catch(error){console.error('Bundled media runtime is unavailable. Run npm install on the target platform. If FFmpeg is incomplete, run npm run repair:media.\n'+error.message);process.exit(1);}
