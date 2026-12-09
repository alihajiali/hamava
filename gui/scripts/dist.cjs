'use strict';
const {spawnSync}=require('node:child_process');const fs=require('node:fs');const path=require('node:path');
function run(args){const result=spawnSync(process.execPath,args,{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
run([path.join(__dirname,'verify-runtime.cjs')]);
// Resolve the CLI from its package so this works with spaces and on Windows without a shell.
const cli=path.join(path.dirname(require.resolve('electron-builder/package.json')),'cli.js');
run([cli,...process.argv.slice(2)]);
