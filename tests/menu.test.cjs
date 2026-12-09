'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function env(opts={}){
 let now=100000,state={available:true,idle:true};const files=new Map(),calls=[],notes=[],timers=[],launches=[];
 const api={fs:{writeFile(p,s){if(opts.writeFail)return {err:1};files.set(p,s);return {err:0};},readFile(p){return files.has(p)?{err:0,data:files.get(p)}:{err:3};},deleteFile(p){if(opts.deleteFail)return {err:1};files.delete(p);return {err:0};}},process:{createProcess(...args){launches.push(args);return {err:opts.launchFail?1:0,data:10};}}};
 const window={cep:opts.noApi?null:api};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../extension/menu.js'),'utf8'),{window,Date:{now:()=>now},setInterval:f=>{timers.push(f);return timers.length;},clearInterval(){},JSON,Number,isFinite});
 window.QuickClipMenu.start({menuFolder:'C:/User Name/menu',menuExe:'C:/User Name/helper.exe'},c=>calls.push(c),()=>state,s=>notes.push(s));
 return {files,calls,notes,launches,poll:()=>timers[0](),send:(command='current',issuedAt=now)=>files.set('C:/User Name/menu/request.json',JSON.stringify({command,issuedAt})),state:s=>state=s,advance:n=>now+=n};
}
test('helper is launched with separate path arguments and commands are dispatched once',()=>{const e=env();assert.deepEqual(e.launches,[['C:/User Name/helper.exe','C:/User Name/menu']]);for(const cmd of ['clip','current','first','settings']){e.send(cmd);e.poll();e.poll();}assert.deepEqual(e.calls,['clip','current','first','settings']);});
test('native RPC busy keeps a request briefly without disabling the hotkey heartbeat',()=>{const e=env();e.state({available:true,idle:false});e.send();e.poll();assert.equal(e.calls.length,0);assert.match(e.files.get('C:/User Name/menu/heartbeat.txt'),/ready$/);e.state({available:true,idle:true});e.poll();assert.deepEqual(e.calls,['current']);});
test('expired requests never export a later changed selection',()=>{const e=env();e.send();e.advance(3001);e.poll();assert.equal(e.calls.length,0);assert.match(e.notes.at(-1),/만료/);});
test('unknown commands and malformed payloads cannot execute code',()=>{const e=env();e.send('eval');e.poll();e.files.set('C:/User Name/menu/request.json','not JSON');e.poll();assert.equal(e.calls.length,0);});
test('unavailable export state consumes and rejects a pending command',()=>{const e=env();e.send();e.state({available:false,idle:true});e.poll();assert.equal(e.calls.length,0);assert.match(e.files.get('C:/User Name/menu/heartbeat.txt'),/busy$/);assert.match(e.notes.at(-1),/작업/);});
test('failure to remove request cannot replay or submit it',()=>{const e=env({deleteFail:true});e.send();e.poll();e.poll();assert.equal(e.calls.length,0);});
test('launch failure and missing CEP process API are actionable',()=>{const e=env({launchFail:true});assert.match(e.notes.at(-1),/실행 실패/);const x=env({noApi:true});assert.match(x.notes.at(-1),/업데이트/);});
test('fresh helper heartbeat reports connected while stale status reports disconnected',()=>{const e=env();e.files.set('C:/User Name/menu/helper-status.txt','ready|100000');e.poll();assert.match(e.notes.at(-1),/연결됨/);e.advance(4000);e.poll();assert.match(e.notes.at(-1),/응답이 없습니다/);});
test('filesystem heartbeat failure is reported without dispatch',()=>{const e=env({writeFail:true});e.send();e.poll();assert.equal(e.calls.length,0);assert.match(e.notes.at(-1),/쓰지 못/);});
