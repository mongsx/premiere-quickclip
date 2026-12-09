'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
(async()=>{
 // Build first: powershell -NoProfile -ExecutionPolicy Bypass -File helper-src\build.ps1  (or set QUICKCLIP_HELPER).
 // This starts the real helper briefly: it registers the Windows mouse hook with a "busy" heartbeat, so it never acts on input.
 const exe=process.env.QUICKCLIP_HELPER||path.resolve(__dirname,'../build/QuickClipMenu.exe');
 await new Promise((resolve,reject)=>cp.execFile(exe,['--self-test'],{windowsHide:true,timeout:10000},e=>e?reject(e):resolve()));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'QuickClip-menu-test-'));
 // busy heartbeat prevents the test helper from consuming any user mouse input.
 await fs.writeFile(path.join(dir,'heartbeat.txt'),Date.now()+'|busy');
 const child=cp.spawn(exe,[dir],{windowsHide:true,stdio:'ignore'});
 const done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',(code,signal)=>resolve({code,signal}));});
 let status='';for(let i=0;i<30;i++){try{status=await fs.readFile(path.join(dir,'helper-status.txt'),'utf8');}catch{}if(status)break;await new Promise(r=>setTimeout(r,100));}
 assert.match(status,/^ready\|/,'Windows mouse hook registration failed');
 await new Promise((resolve,reject)=>cp.execFile(exe,[dir],{windowsHide:true,timeout:3000},e=>e?reject(e):resolve()));
 assert.equal(child.exitCode,null,'Duplicate launch affected active instance');
 let timeout;const exit=await Promise.race([done,new Promise((_,reject)=>{timeout=setTimeout(()=>{child.kill();reject(Error('Helper failed to exit after heartbeat expired'));},22000);})]);clearTimeout(timeout);
 assert.equal(exit.code,0);console.log('PASS: helper self-tests, real Windows hook registration (input disabled), duplicate launch guard, automatic exit after panel heartbeat loss.');
})().catch(e=>{console.error(e);process.exitCode=1;});
