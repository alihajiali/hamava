'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
const files=[...fs.readdirSync('.').filter(f=>/\.(cjs|js)$/.test(f)),...walk('engine'),...walk('tests'),...walk('scripts')].filter(f=>/\.(cjs|js)$/.test(f));
for(const file of files){const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('renderer.js','utf8');
const ids=[...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
if(ids.length!==new Set(ids).size)throw Error('Duplicate HTML ids');
for(const [,id] of js.matchAll(/\$\('([^']+)'\)/g))if(!ids.includes(id))throw Error('Missing HTML element: '+id);
console.log(`Checked ${files.length} JavaScript files and dashboard bindings.`);
