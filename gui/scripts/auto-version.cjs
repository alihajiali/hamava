'use strict';
const fs=require('node:fs');const path=require('node:path');const {execFileSync}=require('node:child_process');
function plan(releases,sha,fallback){
  const stable=releases.filter(r=>!r.prerelease&&/^v?\d+\.\d+\.\d+$/.test(r.tag_name));
  const previous=stable.find(r=>r.target_commitish===sha);
  if(previous)return {tag:previous.tag_name,version:previous.tag_name.replace(/^v/,'')};
  stable.sort((a,b)=>{const x=a.tag_name.replace(/^v/,'').split('.').map(Number),y=b.tag_name.replace(/^v/,'').split('.').map(Number);return y[0]-x[0]||y[1]-x[1]||y[2]-x[2];});
  const latest=stable[0];
  if(!latest)return {version:fallback,tag:'v'+fallback};
  const parts=latest.tag_name.replace(/^v/,'').split('.').map(Number);parts[2]++;
  const version=parts.join('.');return {version,tag:(latest.tag_name.startsWith('v')?'v':'')+version};
}
function applyVersion(version){
  if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Invalid release version');
  const root=path.resolve(__dirname,'..');
  for(const name of ['package.json','package-lock.json']){
    const file=path.join(root,name),data=JSON.parse(fs.readFileSync(file,'utf8'));data.version=version;
    if(data.packages?.[''])data.packages[''].version=version;
    fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
  }
}
if(require.main===module){
  if(process.argv[2]==='apply')applyVersion(process.env.HAMAVA_VERSION);
  else{
    const automatic=process.env.GITHUB_REF==='refs/heads/main'&&['push','workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME);
    let result={version:require('../package.json').version,tag:''};
    if(automatic){
      const pages=JSON.parse(execFileSync('gh',['api','--paginate','--slurp',`repos/${process.env.GITHUB_REPOSITORY}/releases?per_page=100`],{encoding:'utf8'}));
      result=plan(pages.flat(),process.env.GITHUB_SHA,result.version);
    }
    if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,`version=${result.version}\ntag=${result.tag}\n`);
    console.log(JSON.stringify(result));
  }
}
module.exports={plan,applyVersion};
