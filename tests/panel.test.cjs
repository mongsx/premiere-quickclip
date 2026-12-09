'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../extension/index.html'),'utf8');
function env(saved={folder:'C:/out',preset:'C:/p.epr',pattern:'{clip}_{counter}',counter:7},cepRoot){
 const nodes=new Map(),timers=[],calls=[],store=new Map(),intervals=[];let menuBridge;
 for(const m of html.matchAll(/id="([^"]+)"/g)) nodes.set(m[1],{value:'',textContent:'',className:'',disabled:false,open:false});
 const document={getElementById(id){assert.ok(nodes.has(id),'HTML element exists: '+id);return nodes.get(id);},addEventListener(){},hidden:true};
 const window={QuickClipMenu:{start(...args){menuBridge=args;}},__adobe_cep__:{evalScript(script,cb){calls.push({script,cb,answered:false});}},addEventListener(){}};
 if(cepRoot)window.__adobe_cep__.getSystemPath=()=>cepRoot;
 if(saved)store.set('quickclip.settings.v1',JSON.stringify(saved));
 const ctx=vm.createContext({document,window,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},setTimeout:(f,ms)=>{timers.push({f,ms,cleared:false});return timers.length-1;},clearTimeout:id=>{timers[id].cleared=true;},setInterval:f=>intervals.push(f),Date,Number,JSON,Array,Object});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/panel.js'),'utf8'),ctx);
 function reply(method,r){const c=calls.find(c=>!c.answered);assert.ok(c);assert.ok(c.script.startsWith('QuickClipHost.'+method+'('),c.script);c.answered=true;c.cb(JSON.stringify(r));}
 const status=pending=>({ok:true,session:'s1',jobs:[],pending,canCaptureCurrent:true,logPath:'C:/logs/session.jsonl'});
 function boot(){reply('bootstrap',{ok:true,folder:'C:/out',preset:'C:/p.epr'});reply('status',status(0));reply('selectionInfo',{ok:true,label:'영상 2개',video:2,audio:1,detail:'separate'});}
 function step(){const t=timers.find(t=>!t.cleared&&t.ms===0);assert.ok(t);t.cleared=true;t.f();}
 return {nodes,timers,calls,store,intervals,reply,status,boot,step,menu:()=>menuBridge,click:id=>nodes.get(id).onclick()};
}
test('panel has no queue/progress/history UI and uses only actual HTML IDs',()=>{
 const e=env();assert.ok(!html.includes('<progress'));assert.ok(!html.includes('id="queue"'));assert.ok(!html.includes('queue-model.js'));
 e.boot();assert.equal(e.nodes.get('export').disabled,false);assert.match(e.nodes.get('selection').textContent,/2/);
});
test('clean install auto-saves bundled defaults and is ready without manual setup',()=>{
 const e=env(null);assert.equal(e.calls[0].script,'QuickClipHost.bootstrap("","")');
 e.reply('bootstrap',{ok:true,folder:'C:/User/Documents/QuickClip Exports',preset:'C:/Installed/presets/9-16_30fps.epr',usedDefaults:true});
 const s=JSON.parse(e.store.get('quickclip.settings.v1'));assert.equal(s.folder,'C:/User/Documents/QuickClip Exports');assert.equal(s.counter,1);
 assert.equal(s.presetMode,'portrait');assert.match(e.nodes.get('summary').textContent,/1080 × 1920/);
});
test('double clicks and timeout cannot enqueue duplicate exports',()=>{
 const e=env();e.boot();e.click('export');e.click('export');
 e.timers.at(-1).f();assert.match(e.nodes.get('status').textContent,/15초/);assert.equal(e.nodes.get('export').disabled,true);
 e.intervals[0]();e.click('export');assert.equal(e.calls.filter(c=>c.script.includes('.enqueue(')).length,1);
 e.reply('enqueue',{ok:true,count:2,nextCounter:9});assert.equal(JSON.parse(e.store.get('quickclip.settings.v1')).counter,9);
});
test('all selected clips are submitted sequentially even without any queue UI',()=>{
 const e=env();e.boot();e.click('export');e.reply('enqueue',{ok:true,count:2,nextCounter:9});
 e.reply('status',e.status(2));assert.equal(e.nodes.get('export').disabled,true);
 e.intervals[0]();assert.equal(e.calls.filter(c=>c.script.includes('.prepareNext(')).length,1);
 e.reply('prepareNext',{ok:true});e.step();e.reply('status',e.status(1));e.reply('prepareNext',{ok:true});
 e.step();e.reply('status',e.status(0));assert.match(e.nodes.get('status').textContent,/2개 클립.*전달/);assert.equal(e.nodes.get('export').disabled,false);
});
test('preparation failure survives later successful handoffs and is not reported as success',()=>{
 const e=env();e.boot();e.click('export');e.reply('enqueue',{ok:true,count:2,nextCounter:9});
 e.reply('status',e.status(2));e.reply('prepareNext',{ok:false,error:'Cannot load preset'});
 e.step();e.reply('status',e.status(1));e.reply('prepareNext',{ok:true});e.step();e.reply('status',e.status(0));
 assert.equal(e.nodes.get('status').className,'error');assert.match(e.nodes.get('status').textContent,/Cannot load preset/);
});
test('reopening panel services pending submissions without recreating a history list',()=>{
 const e=env();e.reply('bootstrap',{ok:true,folder:'C:/out',preset:'C:/p.epr'});e.reply('status',e.status(1));
 e.reply('prepareNext',{ok:true});e.step();e.reply('status',e.status(0));e.reply('selectionInfo',{ok:true,label:'1',detail:''});
 assert.equal(e.calls.filter(c=>c.script.includes('.enqueue(')).length,0);assert.match(e.nodes.get('status').textContent,/전달했습니다/);
});
test('enqueue failure releases lock and displays error as plain text',()=>{
 const e=env();e.boot();e.click('export');e.reply('enqueue',{ok:false,error:'<img src=x onerror=alert(1)>'});
 assert.equal(e.nodes.get('export').disabled,false);assert.equal(e.nodes.get('status').textContent,'<img src=x onerror=alert(1)>');
});
test('missing bundled defaults does not silently allow export',()=>{
 const e=env(null);e.reply('bootstrap',{ok:false,error:'Preset missing'});
 assert.equal(e.nodes.get('export').disabled,true);assert.equal(e.nodes.get('settings').open,true);
});
test('existing external EPR is remembered and picking a new EPR still requires Save',()=>{
 const e=env();assert.equal(e.calls[0].script,'QuickClipHost.bootstrap("C:/out","C:/p.epr")');e.boot();
 e.click('browsePreset');e.reply('choosePreset',{ok:true,path:'C:/installed/presets/9-16_30fps.epr'});
 assert.equal(JSON.parse(e.store.get('quickclip.settings.v1')).preset,'C:/p.epr');
 e.click('save');e.reply('validate',{ok:true});assert.equal(JSON.parse(e.store.get('quickclip.settings.v1')).preset,'C:/installed/presets/9-16_30fps.epr');
});
test('a v0.7 bundled path becomes the portrait menu option and preserves the counter',()=>{
 const saved={folder:'C:/out',preset:'C:/installed/presets/9-16_30fps.epr',pattern:'{counter}',counter:99};
 const e=env(saved);e.reply('bootstrap',{ok:true,folder:saved.folder,preset:saved.preset,isBundled:true});
 const result=JSON.parse(e.store.get('quickclip.settings.v1'));
 assert.equal(result.presetMode,'portrait');assert.equal(result.counter,99);assert.equal(result.folder,saved.folder);
 assert.equal(result.pattern,saved.pattern);assert.equal(result.preset,'');
});
test('saved custom dimensions and mode are restored on the next startup without reverting to the bundle',()=>{
 const saved={folder:'C:/out',preset:'',pattern:'{counter}',counter:29,presetMode:'custom',customWidth:'960',customHeight:'540'};
 const e=env(saved);e.boot();
 assert.equal(e.nodes.get('presetMode').value,'custom');assert.equal(e.nodes.get('customHeight').value,'540');
 e.menu()[1]('clip');
 assert.equal(e.calls.at(-1).script,'QuickClipHost.enqueue("C:/out","","{counter}",29,{"mode":"custom","width":"960","height":"540"})');
});
test('missing external EPR is retained for repair on upgrade; fixed profiles do not depend on it',()=>{
 const saved={folder:'C:/out',preset:'D:/missing.epr',pattern:'{counter}',counter:17};
 for(const data of [saved,{...saved,presetMode:'landscape'}]){
  const e=env(data);e.reply('bootstrap',{ok:true,folder:data.folder,preset:'C:/installed/presets/9-16_30fps.epr',isBundled:true,presetWarning:'Missing preset'});
  const result=JSON.parse(e.store.get('quickclip.settings.v1'));
  assert.equal(result.preset,data.preset);assert.equal(result.presetMode,data.presetMode||'file');
  assert.equal(e.nodes.get('settings').open,!data.presetMode);
 }
});

test('capture buttons use the bundled PNG route, serialize clicks and save their counter',()=>{
 const e=env();e.boot();assert.equal(e.nodes.get('captureCurrent').disabled,false);assert.equal(e.nodes.get('captureFirst').disabled,false);
 e.click('captureFirst');e.click('captureFirst');e.click('captureCurrent');e.click('export');
 assert.equal(e.calls.filter(c=>c.script.includes('.enqueueCapture(')).length,1);
 assert.equal(e.calls.at(-1).script,'QuickClipHost.enqueueCapture("first","C:/out","{clip}_{counter}",7)');
 assert.equal(e.nodes.get('captureCurrent').disabled,true);assert.equal(e.nodes.get('export').disabled,true);
 e.reply('enqueueCapture',{ok:true,count:2,nextCounter:9});e.reply('status',e.status(2));e.reply('prepareNext',{ok:true,captured:true});
 e.step();e.reply('status',e.status(1));e.reply('prepareNext',{ok:true,captured:true});e.step();e.reply('status',e.status(0));
 assert.match(e.nodes.get('status').textContent,/PNG 2개를 저장/);assert.equal(e.nodes.get('captureFirst').disabled,false);
 assert.equal(JSON.parse(e.store.get('quickclip.settings.v1')).counter,9);
});
test('current scene capture remains available without selected clips; first-frame capture requires video',()=>{
 const e=env();e.reply('bootstrap',{ok:true,folder:'C:/out',preset:'C:/p.epr'});e.reply('status',e.status(0));e.reply('selectionInfo',{ok:false,error:'No selected clips'});
 assert.equal(e.nodes.get('export').disabled,true);assert.equal(e.nodes.get('captureFirst').disabled,true);assert.equal(e.nodes.get('captureCurrent').disabled,false);
 e.click('captureCurrent');assert.ok(e.calls.at(-1).script.includes('enqueueCapture("current"'));
 e.reply('enqueueCapture',{ok:false,error:'No frame at end'});assert.equal(e.nodes.get('captureCurrent').disabled,false);assert.match(e.nodes.get('status').textContent,/No frame/);
});
test('no active sequence disables current scene capture',()=>{
 const e=env();e.reply('bootstrap',{ok:true,folder:'C:/out',preset:'C:/p.epr'});e.reply('status',{...e.status(0),canCaptureCurrent:false});e.reply('selectionInfo',{ok:false,error:'No timeline'});
 assert.equal(e.nodes.get('captureCurrent').disabled,true);e.click('captureCurrent');assert.equal(e.calls.filter(c=>c.script.includes('enqueueCapture')).length,0);
});

test('menu connects after bootstrap and dispatches capture through the same serialized backend',()=>{
 const e=env();e.boot();const bridge=e.menu();assert.ok(bridge);assert.equal(bridge[2]().available,true);bridge[1]('current');assert.ok(e.calls.at(-1).script.includes('enqueueCapture("current"'));bridge[1]('clip');assert.equal(e.calls.filter(c=>c.script.includes('.enqueueCapture(')).length,1);assert.equal(bridge[2]().available,false);
});
test('menu command checks live host selection even when the panel selection label is stale',()=>{
 const e=env();e.reply('bootstrap',{ok:true,folder:'C:/out',preset:'C:/p.epr'});e.reply('status',e.status(0));e.reply('selectionInfo',{ok:false,error:'No selection'});e.menu()[1]('first');assert.ok(e.calls.at(-1).script.includes('enqueueCapture("first"'));
});

test('native CEP extension root is decoded and sent to bootstrap',()=>{
 const e=env(null,'file:///C:/Users/New%20User/QuickClip');assert.equal(e.calls[0].script,'QuickClipHost.bootstrap("","","C:/Users/New User/QuickClip")');
});
