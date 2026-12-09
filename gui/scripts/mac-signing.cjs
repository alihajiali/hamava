'use strict';
const path=require('node:path');const fs=require('node:fs');
module.exports=async context=>{
  if(context.electronPlatformName!=='darwin')return;
  const arch=require('builder-util').Arch[context.arch];
  if(!['arm64','x64'].includes(arch))throw Error('Unsupported macOS signing architecture: '+arch);
  // electron-builder strips ${arch} from mac.binaries paths for non-universal apps.
  // Resolve the platform package explicitly before signing instead.
  const root=path.join(context.appOutDir,context.packager.appInfo.productFilename+'.app','Contents','Resources','app.asar.unpacked','node_modules');
  const binaries=[path.join(root,'ffmpeg-static','ffmpeg'),path.join(root,'@ffprobe-installer','darwin-'+arch,'ffprobe')];
  for(const file of binaries)fs.accessSync(file,fs.constants.X_OK);
  context.packager.platformSpecificBuildOptions.binaries=binaries;
};
