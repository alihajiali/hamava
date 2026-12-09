'use strict';
const path=require('node:path');const {createRequire}=require('node:module');
const supported={darwin:['x64','arm64'],linux:['x64','arm64','arm'],win32:['x64','ia32','arm64']};
function mediaTarget(platform=process.platform,arch=process.arch){
  if(arch==='armv7l')arch='arm';
  if(!supported[platform]?.includes(arch))throw Error(`Unsupported desktop platform: ${platform}/${arch}`);
  return {platform,arch:platform==='win32'&&arch==='arm64'?'x64':arch,emulated:platform==='win32'&&arch==='arm64'};
}
function mediaPaths(platform=process.env.npm_config_platform||process.platform,arch=process.env.npm_config_arch||process.arch){
  const target=mediaTarget(platform,arch),extension=target.platform==='win32'?'.exe':'';
  const ffmpeg=path.join(path.dirname(require.resolve('ffmpeg-static/package.json')),'ffmpeg'+extension);
  const probeRequire=createRequire(require.resolve('@ffprobe-installer/ffprobe/package.json'));
  const ffprobe=probeRequire.resolve(`@ffprobe-installer/${target.platform}-${target.arch}/ffprobe${extension}`);
  const unpack=p=>p.replace(/app\.asar([/\\])/,'app.asar.unpacked$1');
  return {ffmpeg:unpack(ffmpeg),ffprobe:unpack(ffprobe)};
}
module.exports={mediaTarget,mediaPaths};
