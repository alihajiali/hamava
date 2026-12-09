'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const {mediaTarget}=require('../engine/platform.cjs');
test('supported CPU targets map to available media binaries',()=>{for(const [platform,arch] of [['darwin','x64'],['darwin','arm64'],['linux','x64'],['linux','arm64'],['linux','arm'],['win32','x64'],['win32','ia32']])assert.deepEqual(mediaTarget(platform,arch),{platform,arch,emulated:false});assert.equal(mediaTarget('linux','armv7l').arch,'arm');});
test('Windows ARM64 explicitly uses x64 media binaries under Windows emulation',()=>{assert.deepEqual(mediaTarget('win32','arm64'),{platform:'win32',arch:'x64',emulated:true});});
test('unsupported CPUs fail instead of shipping the wrong executable',()=>{for(const [platform,arch] of [['darwin','ia32'],['linux','riscv64'],['linux','s390x']])assert.throws(()=>mediaTarget(platform,arch),/Unsupported/);});
