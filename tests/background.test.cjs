'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../extension'),source=n=>fs.readFileSync(path.join(dir,n),'utf8');
const serviceId='io.github.mongsx.quickclip.panel',uiId='io.github.mongsx.quickclip.ui',prefix='io.github.mongsx.quickclip.v8.';
function env(){
 const listeners=[],opens=[],events=[],calls=[],store=new Map([['quickclip.settings.v1',JSON.stringify({folder:'C:/custom',preset:'C:/custom.epr',pattern:'{clip}_{counter}',counter:42})]]);
 let menu,service;
 function context(id,html){
  const nodes=new Map(),intervals=[],timers=[];
  for(const match of html.matchAll(/id="([^"]+)"/g))nodes.set(match[1],{value:'',textContent:'',className:'',disabled:true,open:false});
  const native={
   getExtensionId:()=>id,getSystemPath:()=>'file:///C:/QuickClip',
   addEventListener(type,handler){listeners.push({owner:id,type,handler});},
   dispatchEvent(event){events.push(event);listeners.filter(l=>l.type===event.type).slice().forEach(l=>l.handler(event));},
   requestOpenExtension(target){opens.push({from:id,target});},
   evalScript(script,cb){calls.push({script,cb,answered:false,owner:id});}
  };
  const window={__adobe_cep__:native,addEventListener(){},QuickClipMenu:{start(...args){menu=args;}}};
  const document={getElementById:k=>{assert.ok(nodes.has(k),k);return nodes.get(k);},addEventListener(){},hidden:id===serviceId};
  const ctx=vm.createContext({window,document,Date,Math,Number,JSON,Array,Object,isFinite,
   localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
   setInterval:(f,ms)=>{intervals.push({f,ms});return intervals.length;},clearInterval(){},
   setTimeout:(f,ms)=>{timers.push({f,ms,cleared:false});return timers.length-1;},clearTimeout:i=>{timers[i].cleared=true;}
  });
  return {ctx,nodes,intervals,timers,native,run:n=>vm.runInContext(source(n),ctx),click:k=>nodes.get(k).onclick()};
 }
 service=context(serviceId,source('index.html'));
 ['bridge.js','service.js','panel.js'].forEach(service.run);
 function reply(method,result){
  const c=calls.find(c=>!c.answered);assert.ok(c,'pending RPC');assert.ok(c.script.startsWith('QuickClipHost.'+method+'('),c.script);c.answered=true;c.cb(JSON.stringify(result));
 }
 function status(pending){return {ok:true,pending,canCaptureCurrent:true};}
 function boot(){reply('bootstrap',{ok:true,folder:'C:/custom',preset:'C:/custom.epr'});reply('status',status(0));reply('selectionInfo',{ok:true,video:2,label:'영상 2개',detail:'separate'});}
 function openUI(){const ui=context(uiId,source('ui.html'));['bridge.js','ui.js'].forEach(ui.run);return ui;}
 function closeUI(){for(let i=listeners.length-1;i>=0;i--)if(listeners[i].owner===uiId)listeners.splice(i,1);}
 function flush(){service.intervals.find(x=>x.ms===250).f();}
 function step(){const t=service.timers.find(t=>!t.cleared&&t.ms===0);assert.ok(t);t.cleared=true;t.f();}
 function send(r,from=uiId){service.native.dispatchEvent({type:prefix+'request',appId:'PPRO',extensionId:from,data:JSON.stringify(r)});}
 return {service,calls,events,opens,store,boot,reply,status,openUI,closeUI,flush,step,send,menu:()=>menu};
}
test('manifest auto-starts the original invisible owner and exposes a separate UI without host script',()=>{
 const manifest=source('CSXS/manifest.xml');
 assert.match(manifest,/<Extension Id="io.github.mongsx.quickclip.panel"><DispatchInfo>[\s\S]*?<AutoVisible>false<\/AutoVisible>[\s\S]*?<Event>com.adobe.csxs.events.ApplicationActivate<\/Event>[\s\S]*?<Type>Custom<\/Type>/);
 assert.match(manifest,/<Extension Id="io.github.mongsx.quickclip.ui"><DispatchInfo>[\s\S]*?<MainPath>.\/ui.html<\/MainPath>/);
 assert.equal((manifest.match(/<ScriptPath>/g)||[]).length,1);
 assert.ok(manifest.includes('<Parameter>--disable-background-timer-throttling</Parameter>'));
 assert.ok(!source('ui.html').includes('src="panel.js"'));assert.ok(!source('ui.html').includes('src="menu.js"'));
});
test('auto-started owner keeps prior folder, preset, filename and counter without opening UI',()=>{
 const e=env();assert.match(e.calls[0].script,/C:\/custom/);e.boot();
 assert.equal(e.opens.length,0);assert.ok(e.menu());e.menu()[1]('current');
 assert.equal(e.calls.at(-1).script,'QuickClipHost.enqueueCapture("current","C:/custom","{clip}_{counter}",42)');
 assert.ok(e.calls.every(c=>c.owner===serviceId));
});
test('closing UI before any action does not remove menu or background heartbeat ownership',()=>{
 const e=env();e.boot();const ui=e.openUI();e.closeUI();
 assert.equal(e.menu()[2]().available,true);e.menu()[1]('first');
 assert.match(e.calls.at(-1).script,/enqueueCapture\("first"/);
 assert.equal(e.calls.filter(c=>c.script.includes('enqueueCapture')).length,1);
});
test('all captures continue after UI closes during an active batch',()=>{
 const e=env();e.boot();const ui=e.openUI();ui.click('captureFirst');e.closeUI();
 e.reply('enqueueCapture',{ok:true,count:2,nextCounter:44});e.reply('status',e.status(2));e.reply('prepareNext',{ok:true,captured:true});
 e.step();e.reply('status',e.status(1));e.reply('prepareNext',{ok:true,captured:true});e.step();e.reply('status',e.status(0));
 assert.equal(e.service.nodes.get('status').textContent,'PNG 2개를 저장했습니다.');
 assert.equal(JSON.parse(e.store.get('quickclip.settings.v1')).counter,44);
 const reopened=e.openUI();assert.equal(reopened.nodes.get('status').textContent,'PNG 2개를 저장했습니다.');
 assert.equal(e.calls.filter(c=>c.script.includes('enqueueCapture')).length,1);
});
test('closing UI during video handoff still submits the remaining clips',()=>{
 const e=env();e.boot();const ui=e.openUI();ui.click('export');e.closeUI();
 e.reply('enqueue',{ok:true,count:2,nextCounter:44});e.reply('status',e.status(2));e.reply('prepareNext',{ok:true});
 e.step();e.reply('status',e.status(1));e.reply('prepareNext',{ok:true});e.step();e.reply('status',e.status(0));
 assert.match(e.service.nodes.get('status').textContent,/2개 클립.*전달/);
 assert.equal(e.calls.filter(c=>c.script.includes('.enqueue(')).length,1);
});
test('reopening UI does not bootstrap, launch another helper or create another host connection',()=>{
 const e=env();e.boot();e.openUI();e.closeUI();e.openUI();
 assert.equal(e.calls.filter(c=>c.script.includes('.bootstrap(')).length,1);
 assert.ok(e.calls.every(c=>c.owner===serviceId));assert.equal(e.opens.filter(x=>x.target===serviceId).length,2);
});
test('settings edited in visible UI are saved by sole owner and used by closed-panel menu',()=>{
 const e=env();e.boot();const ui=e.openUI();ui.nodes.get('folder').value='D:/New';
 ui.click('save');assert.equal(e.calls.at(-1).script,'QuickClipHost.validate("D:/New","C:/custom.epr","{clip}_{counter}",{"mode":"file"})');
 e.reply('validate',{ok:true});e.flush();e.closeUI();e.menu()[1]('current');
 assert.equal(e.calls.at(-1).script,'QuickClipHost.enqueueCapture("current","D:/New","{clip}_{counter}",42)');
});
test('state updates preserve unsaved typing and browse replies update the intended field',()=>{
 const e=env();e.boot();const ui=e.openUI();ui.nodes.get('folder').value='draft';
 e.flush();assert.equal(ui.nodes.get('folder').value,'draft');
 ui.click('browsePreset');e.reply('choosePreset',{ok:true,path:'D:/New.epr'});e.flush();
 assert.equal(ui.nodes.get('folder').value,'draft');assert.equal(ui.nodes.get('preset').value,'D:/New.epr');
 assert.equal(JSON.parse(e.store.get('quickclip.settings.v1')).preset,'C:/custom.epr');
});
test('rapid clicks and duplicate CEP events cannot create duplicate captures',()=>{
 const e=env();e.boot();const ui=e.openUI();ui.click('captureCurrent');ui.click('captureCurrent');
 const command=e.events.find(x=>x.type===prefix+'request'&&JSON.parse(x.data).kind==='click');
 e.send(JSON.parse(command.data));assert.equal(e.calls.filter(c=>c.script.includes('.enqueueCapture(')).length,1);
});
test('expired, foreign, malformed and unsupported actions cannot invoke host RPC',()=>{
 const e=env();e.boot();const before=e.calls.length;
 e.send({kind:'click',id:'a',at:Date.now()-4000,button:'captureCurrent'});
 e.send({kind:'click',id:'b',at:Date.now(),button:'evalScript'});
 e.send({kind:'click',id:'c',at:Date.now(),button:'captureCurrent'},'other.extension');
 e.service.native.dispatchEvent({type:prefix+'request',extensionId:uiId,appId:'PPRO',data:'{'});
 assert.equal(e.calls.length,before);
});
test('hidden operation errors reveal the UI and retain the actual error without retry',()=>{
 const e=env();e.boot();e.menu()[1]('current');e.reply('enqueueCapture',{ok:false,error:'Disk unavailable'});
 assert.equal(e.opens.at(-1).target,uiId);const ui=e.openUI();assert.equal(ui.nodes.get('status').textContent,'Disk unavailable');
 assert.equal(e.calls.filter(c=>c.script.includes('enqueueCapture')).length,1);
});
test('menu settings command opens UI without exporting',()=>{
 const e=env();e.boot();const before=e.calls.length;e.menu()[1]('settings');
 assert.equal(e.opens.at(-1).target,uiId);assert.equal(e.calls.length,before);
});
test('UI does not re-open settings details on every background update',()=>{
 const e=env();e.boot();e.service.nodes.get('settings').open=true;const ui=e.openUI();
 assert.equal(ui.nodes.get('settings').open,true);ui.nodes.get('settings').open=false;e.flush();assert.equal(ui.nodes.get('settings').open,false);
});
test('changing to Custom reveals both inputs and leaves drafts intact until Save',()=>{
 const e=env();e.boot();const ui=e.openUI(),node=k=>ui.nodes.get(k);
 node('presetMode').value='custom';node('presetMode').onchange();
 node('customWidth').value='1080';node('customHeight').value='1350';
 e.flush();assert.equal(node('customSize').hidden,false);assert.equal(node('filePreset').hidden,true);
 assert.equal(node('customHeight').value,'1350');
 ui.click('save');
 assert.equal(e.calls.at(-1).script,'QuickClipHost.validate("C:/custom","C:/custom.epr","{clip}_{counter}",{"mode":"custom","width":"1080","height":"1350"})');
 e.reply('validate',{ok:true});e.flush();e.closeUI();
 e.menu()[1]('clip');
 assert.equal(e.calls.at(-1).script,'QuickClipHost.enqueue("C:/custom","C:/custom.epr","{clip}_{counter}",42,{"mode":"custom","width":"1080","height":"1350"})');
});
test('invalid draft cannot replace the saved menu profile or change capture settings',()=>{
 const e=env();e.boot();const ui=e.openUI();
 ui.nodes.get('presetMode').value='custom';ui.nodes.get('customWidth').value='1001';ui.nodes.get('customHeight').value='1000';
 ui.click('save');e.reply('validate',{ok:false,error:'짝수 픽셀을 입력하세요.'});e.flush();
 assert.match(ui.nodes.get('status').textContent,/짝수/);
 assert.equal(JSON.parse(e.store.get('quickclip.settings.v1')).presetMode,'file');
 e.closeUI();e.menu()[1]('current');
 assert.equal(e.calls.at(-1).script,'QuickClipHost.enqueueCapture("current","C:/custom","{clip}_{counter}",42)');
});
test('a second settings menu action re-expands a collapsed section',()=>{
 const e=env();e.boot();const ui=e.openUI();e.menu()[1]('settings');
 assert.equal(ui.nodes.get('settings').open,true);ui.nodes.get('settings').open=false;e.flush();
 assert.equal(ui.nodes.get('settings').open,false);e.menu()[1]('settings');assert.equal(ui.nodes.get('settings').open,true);
});
test('panel export never silently uses an old size after a dropdown edit',()=>{
 const e=env();e.boot();const ui=e.openUI();
 ui.nodes.get('presetMode').value='landscape';ui.click('export');e.flush();
 assert.match(ui.nodes.get('status').textContent,/설정 저장/);assert.equal(e.calls.filter(c=>c.script.startsWith('QuickClipHost.enqueue(')).length,0);
 e.closeUI();e.menu()[1]('clip');
 assert.equal(e.calls.at(-1).script,'QuickClipHost.enqueue("C:/custom","C:/custom.epr","{clip}_{counter}",42,{"mode":"file"})');
});
