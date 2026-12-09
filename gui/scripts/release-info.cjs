'use strict';
const fs=require('node:fs');const path=require('node:path');const {mediaTarget}=require('../engine/platform.cjs');
const pkg=require('../package.json');const matrix=require('../../.github/build-targets.json');
const ids=new Set();for(const target of matrix.include){if(ids.has(target.id))throw Error('Duplicate target: '+target.id);ids.add(target.id);const media=mediaTarget(target.platform,target.arch);if(media.arch!==target.media_arch)throw Error('Media architecture mismatch: '+target.id);}
if(process.env.GITHUB_REF_TYPE==='tag'&&process.env.GITHUB_REF_NAME!=='v'+pkg.version)throw Error('Release tag must equal v'+pkg.version);
console.log(`Hamava ${pkg.version}: ${ids.size} OS/CPU build targets.`);
if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'matrix='+JSON.stringify(matrix)+'\n');
