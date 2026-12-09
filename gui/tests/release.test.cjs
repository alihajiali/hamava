'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const {plan}=require('../scripts/auto-version.cjs');
test('release increments the highest stable patch, preserves tag style, and ignores prereleases',()=>{
  assert.deepEqual(plan([{tag_name:'0.0.1'},{tag_name:'0.0.9'},{tag_name:'v9.0.0',prerelease:true}],'new','1.0.0'),{version:'0.0.10',tag:'0.0.10'});
  assert.deepEqual(plan([{tag_name:'v2.3.9'},{tag_name:'v2.3.10'}],'new','1.0.0'),{version:'2.3.11',tag:'v2.3.11'});
});
test('rerunning the same commit reuses its release even if still a draft',()=>{
  assert.deepEqual(plan([{tag_name:'0.0.2',target_commitish:'same',draft:true}],'same','1.0.0'),{version:'0.0.2',tag:'0.0.2'});
});
test('first release uses package version',()=>assert.deepEqual(plan([],'new','1.0.0'),{version:'1.0.0',tag:'v1.0.0'}));
