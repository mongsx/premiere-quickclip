'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../extension/host.jsx'),'utf8'),T=254016000000;
const SYSTEM=year=>'C:/Program Files/Adobe/Adobe Media Encoder '+year+'/MediaIO/systempresets';
function env(opts={}){
 const files=new Map([['C:/preset.epr','<PremiereData><DoCaptions>true</DoCaptions><DoVideo>true</DoVideo><DoAudio>true</DoAudio></PremiereData>']]);
 const dirs=new Set(['C:/out','C:/temp','C:/data']);
 const extensionFile=opts.extensionFile||'C:/installed/host.jsx';
 function installedPreset(name){return fs.readFileSync(path.join(__dirname,'../extension/presets',name),'utf8');}
 if(!opts.missingBundled)files.set(extensionFile.replace(/[^/]+$/,'presets/9-16_30fps.epr'),installedPreset('9-16_30fps.epr'));
 // Adobe system presets are read from the user's Adobe installation; tests use synthetic fixtures at those paths.
 const fixture=name=>fs.readFileSync(path.join(__dirname,'fixtures',name),'utf8');
 if(!opts.missingMatchSource)for(const year of [2025,2026])files.set(SYSTEM(year)+'/4E49434B_48323634/01 - Match Source - High bitrate.epr',fixture('match-source-h264.epr').replace('{YEAR}',year));
 if(!opts.missingPng)files.set(SYSTEM(2026)+'/3F3F3F3F_504E4720/PNG Sequence (Match Source).epr',fixture('png-sequence.epr'));
 const helperDir=extensionFile.replace(/[^/]+$/,'');
 if(!opts.missingHelper){files.set(helperDir+'helper/current.json','{"path":"helper/0123456789ab/QuickClipMenu.exe","sha256":"x","sourceSha256":"y"}');files.set(helperDir+'helper/0123456789ab/QuickClipMenu.exe','MZ');}
 const norm=p=>String(p).replace(/\\/g,'/');
 function File(p){this.fsName=norm(p);this.mode='';}
 Object.defineProperties(File.prototype,{exists:{get(){return files.has(this.fsName);}},length:{get(){return (files.get(this.fsName)||'').length;}},parent:{get(){return new Folder(this.fsName.replace(/\/[^/]+$/,''));}}});
 File.prototype.open=function(m){this.mode=m;return m!=='r'||this.exists;};
 File.prototype.read=function(){return files.get(this.fsName);};
 File.prototype.write=function(s){files.set(this.fsName,(this.mode==='a'?files.get(this.fsName)||'':'')+s);return true;};
 File.prototype.writeln=function(s){return this.write(s+'\n');};
 File.prototype.close=function(){};
 File.prototype.remove=function(){files.delete(this.fsName);return true;};
 function Folder(p){this.fsName=norm(p);}
 Object.defineProperty(Folder.prototype,'exists',{get(){return dirs.has(this.fsName);}});
 Folder.prototype.create=function(){dirs.add(this.fsName);return true;};Folder.prototype.execute=()=>true;
 Folder.temp=new Folder('C:/temp');Folder.userData=new Folder('C:/data');Folder.myDocuments=new Folder(opts.documents||'C:/Documents');
 const tm=s=>({seconds:s,ticks:String(Math.round(s*T))});let nodeCounter=0;
 function clip(name,start,end,selected,g=0){
  return {name,start:tm(start),end:tm(end),inPoint:tm(20),outPoint:tm(20+end-start),nodeId:'n'+(++nodeCounter),mediaType:g?'Audio':'Video',
   projectItem:{nodeId:name},disabled:false,_selected:selected,_linked:[],isSelected(){return this._selected;},getLinkedItems(){const a=this._linked.slice();a.numItems=a.length;return a;}};
 }
 const v=[[clip('A.mp4',10,12,true),clip('C.mp4',20,23,false)],[clip('B.mp4',10,12,true)]];
 const a=[[clip('A.mp4',10,12,true,1)],[clip('music.wav',0,60,false,1)]];
 v[0][0]._linked=[v[0][0],a[0][0]];a[0][0]._linked=[v[0][0],a[0][0]];
 const tracks=rows=>{const ts=rows.map(clips=>{clips.numItems=clips.length;return {clips};});ts.numTracks=ts.length;return ts;};
 let seqCount=0;const deleted=[],submitted=[],direct=[],events={},starts=[],binds=[],launches=[];
 const project={path:'C:/project.prproj',documentID:'project1',rootItem:{nodeId:'root'},sequences:[],activeSequence:null,
  openSequence(id){this.activeSequence=this.sequences.find(s=>s.sequenceID===id);},
  deleteSequence(s){deleted.push(s.sequenceID);if(opts.cleanupFail)return false;this.sequences.splice(this.sequences.indexOf(s),1);this.sequences.numSequences=this.sequences.length;return true;}};
 function createSeq(v,a,id){
  const s={name:'Sequence',sequenceID:id,videoTracks:tracks(v),audioTracks:tracks(a),timebase:String(opts.timebase||T/30),end:String(T*60),playhead:10,inMark:2,outMark:9};
  s.getSelection=()=>[].concat(...v,...a).filter(c=>c._selected).concat(opts.extraSelection?[{mediaType:'Caption'}]:[]);
  s.getPlayerPosition=()=>tm(s.playhead);
  s.getExportFileExtension=preset=>/1347307296/.test(files.get(preset)||'')?(opts.captureExt||'png'):(opts.ext||'mp4');
  s.setInPoint=n=>{s.inMark=n;};s.setOutPoint=n=>{s.outMark=n;};
  s.getInPointAsTime=()=>tm(s.inMark);s.getOutPointAsTime=()=>tm(s.outMark);
   s.exportAsMediaDirect=(out,preset,range)=>{
   assert.equal(range,1);assert.match(files.get(preset),/1347307296/,'Only PNG captures can use direct export');
   direct.push({seq:s,out,preset,presetText:files.get(preset)});
   if(opts.directThrow)throw Error('Direct render failed');
   if(!opts.noDirectOutput)files.set(out,opts.badPng?'not a png file':'\x89PNG\r\n\x1a\nframe pixels');
   return 'No Error';
  };
  s.clone=()=>{
   function cloneRows(rows){return rows.map(row=>row.map(c=>{
    const n=clip(c.name,c.start.seconds,c.end.seconds,c._selected,c.mediaType==='Audio'?1:0);
    n.inPoint=tm(c.inPoint.seconds);n.outPoint=tm(c.outPoint.seconds);n.projectItem={nodeId:c.projectItem.nodeId};n.disabled=c.disabled;
    if(opts.badClone)n.name+='BAD';
    if(opts.disableFail)Object.defineProperty(n,'disabled',{get(){return false;},set(_){}});
    return n;
   }));}
   const cp=createSeq(cloneRows(v),cloneRows(a),'clone'+(++seqCount));cp.timebase=s.timebase;cp.end=s.end;cp.playhead=s.playhead;cp.inMark=s.inMark;cp.outMark=s.outMark;project.sequences.push(cp);project.sequences.numSequences=project.sequences.length;project.activeSequence=cp;return true;
  };return s;
 }
 const original=createSeq(v,a,'original');project.sequences.push(original);project.sequences.numSequences=1;project.activeSequence=original;
 const encoder={bind(n,cb){events[n]=cb;binds.push(n);},launchEncoder(){launches.push(true);return 0;},startBatch(){starts.push(true);return 1;},
  encodeSequence(seq,out,preset,range,remove,start){
   assert.equal(range,1);assert.equal(remove,0);assert.equal(start,0);assert.match(files.get(preset),opts.currentCapture?/<DoCaptions>true/:/<DoCaptions>false/);
   const id='job'+(submitted.length+1);submitted.push({seq,out,preset,id});
   if(opts.encodeThrow)throw Error('handoff transport error');
   if(opts.noID)return 0;
   if(opts.earlyQueued)events.onEncoderJobQueued(id);
   return id;
  }};
 const ctx=vm.createContext({File,Folder,app:{project,encoder,version:opts.version||'26.0'},$:{fileName:extensionFile,getenv(){return 'C:/Program Files';}}});vm.runInContext(code,ctx,{filename:'host.jsx'});
 const api=ctx.QuickClipHost,call=(method,...args)=>JSON.parse(api[method](...args));
 return {ctx,api,call,files,dirs,clip,original,project,deleted,submitted,direct,events,starts,binds,launches,
  enqueue:()=>call('enqueue','C:/out','C:/preset.epr','{clip}_{counter}',1),
  prepare:()=>call('prepareNext'),status:()=>call('status'),
  complete(index=0){const s=submitted[index];files.set(s.out,'video bytes');events.onEncoderJobComplete(s.id,s.out);}};
}
function originalState(s){return JSON.stringify({name:s.name,inMark:s.inMark,outMark:s.outMark,playhead:s.playhead,v:s.videoTracks.map(t=>t.clips.map(c=>[c.name,c.start.seconds,c.end.seconds,c.disabled,c._selected])),a:s.audioTracks.map(t=>t.clips.map(c=>[c.name,c.disabled,c._selected]))});}
test('overlapping videos produce two separate jobs, each with only its own selected audio',()=>{
 const e=env(),before=originalState(e.original);assert.equal(e.enqueue().count,2);
 assert.equal(e.prepare().ok,true);assert.equal(e.prepare().ok,true);assert.equal(e.submitted.length,2);
 const one=e.submitted[0].seq,two=e.submitted[1].seq;
 assert.equal(one.videoTracks[0].clips[0].disabled,false);assert.equal(one.videoTracks[1].clips[0].disabled,true);
 assert.equal(one.audioTracks[0].clips[0].disabled,false);assert.equal(one.audioTracks[1].clips[0].disabled,true);
 assert.equal(two.videoTracks[0].clips[0].disabled,true);assert.equal(two.videoTracks[1].clips[0].disabled,false);
 assert.equal(two.audioTracks[0].clips[0].disabled,true);
 assert.deepEqual([one.inMark,one.outMark,two.inMark,two.outMark],[10,12,10,12]);
 assert.notEqual(e.submitted[0].out,e.submitted[1].out);assert.equal(originalState(e.original),before);assert.equal(e.project.activeSequence,e.original);
});
test('noncontiguous clips use individual exact ranges instead of combined span',()=>{
 const e=env();e.original.videoTracks[0].clips[1]._selected=true;assert.equal(e.enqueue().count,3);
 for(let i=0;i<3;i++)e.prepare();assert.equal(e.submitted[2].seq.inMark,20);assert.equal(e.submitted[2].seq.outMark,23);
});
test('unselected linked audio is excluded',()=>{const e=env();e.original.audioTracks[0].clips[0]._selected=false;e.enqueue();e.prepare();assert.equal(e.submitted[0].seq.audioTracks[0].clips[0].disabled,true);});
test('standalone selected audio gets a separate audio-only preset copy',()=>{
 const e=env();e.original.audioTracks[1].clips[0]._selected=true;assert.equal(e.enqueue().count,3);e.prepare();
 assert.match(e.files.get(e.submitted[0].preset),/<DoVideo>false/);assert.match(e.files.get('C:/preset.epr'),/<DoVideo>true/);
});
test('presets with audio disabled reject standalone audio, other jobs continue',()=>{
 const e=env();e.files.set('C:/preset.epr','<PremiereData><DoVideo>true</DoVideo><DoAudio>false</DoAudio></PremiereData>');
 e.original.audioTracks[1].clips[0]._selected=true;e.enqueue();assert.equal(e.prepare().ok,false);assert.equal(e.prepare().ok,true);
});
test('job IDs do not imply completion; copies survive until terminal AME event',()=>{
 const e=env();e.enqueue();e.prepare();const s=e.submitted[0],id=s.seq.sequenceID;
 assert.equal(e.status().jobs[0].state,'submitted');assert.ok(!e.deleted.includes(id));assert.ok(e.files.has(s.preset));
 e.complete();assert.equal(e.status().jobs[0].state,'done');assert.ok(e.deleted.includes(id));assert.ok(!e.files.has(s.preset));
});
test('an existing partial file is never mistaken for a completed export',()=>{
 const e=env();e.enqueue();e.prepare();e.files.set(e.submitted[0].out,'partial');assert.equal(e.status().jobs[0].state,'submitted');
});
test('progress is keyed by encoder job ID, and cannot regress a completed job',()=>{
 const e=env();e.enqueue();e.prepare();e.prepare();e.events.onEncoderJobProgress('job2',42.5);
 let s=e.status();assert.equal(s.jobs[1].state,'encoding');assert.equal(s.jobs[1].progress,42.5);assert.equal(s.jobs[0].progress,null);
 e.complete(1);e.events.onEncoderJobProgress('job2',10);assert.equal(e.status().jobs[1].progress,100);
});
test('complete callback with missing output is a visible failure',()=>{
 const e=env();e.enqueue();e.prepare();e.events.onEncoderJobComplete('job1','C:/out/no.mp4');assert.equal(e.status().jobs[0].state,'failed');
});
test('error/cancel callbacks preserve files and report the actual failure',()=>{
 const e=env();e.enqueue();e.prepare();e.prepare();e.files.set(e.submitted[0].out,'partial');
 e.events.onEncoderJobError('job1','GPU renderer failed');e.events.onEncoderJobCanceled('job2');
 const s=e.status();assert.equal(s.jobs[0].state,'failed');assert.match(s.jobs[0].message,/GPU/);assert.equal(s.jobs[1].state,'canceled');assert.equal(e.files.get(e.submitted[0].out),'partial');
});
test('queued callback arriving before encodeSequence returns is reconciled',()=>{
 const e=env({earlyQueued:true});e.enqueue();e.prepare();assert.equal(e.status().jobs[0].state,'queued');assert.ok(e.starts.length>=1);
});
test('AME startup request is made again only when registration is confirmed',()=>{
 const e=env();e.enqueue();e.prepare();const count=e.starts.length;e.events.onEncoderJobQueued('job1');assert.ok(e.starts.length>count);
});
test('cold or failed encoder returning no job ID does not leave eternal rendering',()=>{
 const e=env({noID:true});e.enqueue();assert.equal(e.prepare().ok,false);assert.equal(e.status().jobs[0].state,'failed');
});
test('uncertain handoff retains its source and never automatically resubmits',()=>{
 const e=env({encodeThrow:true});e.enqueue();e.prepare();const s=e.status();assert.equal(s.jobs[0].state,'unknown');
 assert.ok(!e.deleted.includes(e.submitted[0].seq.sequenceID));e.prepare();e.prepare();assert.equal(e.submitted.length,2);
});
test('queue capture freezes clips even if user edits original before submission',()=>{
 const e=env();e.enqueue();e.original.videoTracks[0].clips[0].name='edited';e.prepare();assert.equal(e.submitted[0].seq.videoTracks[0].clips[0].name,'A.mp4');
});
test('duplicate names are reserved even before AME has created files',()=>{
 const e=env();e.original.videoTracks[1].clips[0].name='A.mp4';e.call('enqueue','C:/out','C:/preset.epr','same',1);
 e.prepare();e.prepare();assert.equal(e.submitted[0].out,'C:/out/same.mp4');assert.equal(e.submitted[1].out,'C:/out/same_001.mp4');
});
test('existing output is never overwritten',()=>{const e=env();e.files.set('C:/out/A_001.mp4','existing');e.enqueue();e.prepare();assert.equal(e.submitted[0].out,'C:/out/A_001_001.mp4');assert.equal(e.files.get('C:/out/A_001.mp4'),'existing');});
test('unsupported caption selection fails before making a snapshot',()=>{const e=env({extraSelection:true});assert.equal(e.enqueue().ok,false);assert.equal(e.project.sequences.length,1);});
test('clone mismatch cannot export wrong clips',()=>{const e=env({badClone:true});e.enqueue();assert.equal(e.prepare().ok,false);assert.equal(e.submitted.length,0);});
test('failed isolation cannot leak unselected media',()=>{const e=env({disableFail:true});e.enqueue();assert.equal(e.prepare().ok,false);assert.equal(e.submitted.length,0);});
test('disabled clip fails individually instead of blank output',()=>{const e=env();e.original.videoTracks[0].clips[0].disabled=true;e.enqueue();assert.equal(e.prepare().ok,false);assert.equal(e.prepare().ok,true);});
test('pending cancellation does not cancel or delete submitted work',()=>{
 const e=env();e.enqueue();e.prepare();const id=e.submitted[0].seq.sequenceID;assert.equal(e.call('cancelWaiting').count,1);
 const s=e.status();assert.equal(s.jobs[0].state,'submitted');assert.equal(s.jobs[1].state,'canceled');assert.ok(!e.deleted.includes(id));
});
test('closing/changing project stops pending preparation without touching other project',()=>{
 const e=env();e.enqueue();e.project.documentID='other';assert.equal(e.prepare().ok,false);assert.equal(e.submitted.length,0);assert.deepEqual(e.deleted,[]);
});
test('reload retains current queue and avoids duplicate event binding',()=>{
 const e=env();e.enqueue();e.prepare();vm.runInContext(code,e.ctx);assert.equal(JSON.parse(e.ctx.QuickClipHost.status()).jobs.length,2);e.prepare();assert.equal(e.binds.length,5);
});
test('logs record boundary before slow native handoff and its return',()=>{
 const e=env();e.enqueue();e.prepare();const p=e.status().logPath,lines=e.files.get(p).trim().split('\n').map(JSON.parse);
 const names=lines.map(r=>r.event);assert.ok(names.indexOf('ame.encodeSequence.begin')<names.indexOf('ame.encodeSequence.return'));
});
test('cleanup failure is visible without deleting original',()=>{
 const e=env({cleanupFail:true});e.enqueue();e.prepare();e.complete();const s=e.status();assert.equal(s.jobs[0].state,'done');assert.match(s.jobs[0].warning,/정리/);assert.ok(!e.deleted.includes('original'));
});
test('single-file preset restriction and source settings validation',()=>{
 const e=env({ext:'png'});e.enqueue();assert.equal(e.prepare().ok,false);assert.equal(e.submitted.length,0);
 const x=env();x.files.delete('C:/preset.epr');assert.equal(x.enqueue().ok,false);assert.equal(x.project.sequences.length,1);
});


test('unrelated AME events outside handoff are never replayed for a new job',()=>{
 const e=env();e.api._test.event('error','job1','unrelated old job');
 e.enqueue();e.prepare();assert.equal(e.status().jobs[0].state,'submitted');
});
test('a late queued event cannot regress an encoding job or restart the queue',()=>{
 const e=env();e.enqueue();e.prepare();e.events.onEncoderJobProgress('job1',25);
 const n=e.starts.length;e.events.onEncoderJobQueued('job1');
 assert.equal(e.status().jobs[0].state,'encoding');assert.equal(e.starts.length,n);
});
test('ambiguous fractional progress stays indeterminate and invalid values cannot mislead',()=>{
 const e=env();e.enqueue();e.prepare();e.events.onEncoderJobProgress('job1',0.5);
 assert.equal(e.status().jobs[0].progress,null);assert.equal(e.status().jobs[0].progressRaw,0.5);
 e.events.onEncoderJobProgress('job1',30);e.events.onEncoderJobProgress('job1',20);
 assert.equal(e.status().jobs[0].progress,30);
 e.events.onEncoderJobProgress('job1',900);assert.equal(e.status().jobs[0].progress,30);
});
test('actual completion path is honored when AME changes the output name',()=>{
 const e=env();e.enqueue();e.prepare();const path=e.submitted[0].out.replace('.mp4','_preset.mp4');
 e.files.set(path,'video bytes');e.events.onEncoderJobComplete('job1',path);
 assert.equal(e.status().jobs[0].state,'done');assert.equal(e.status().jobs[0].path,path);
});


test('fresh install discovers installed preset and creates user Documents output',()=>{
 const e=env(),r=e.call('bootstrap','','');assert.equal(r.ok,true);assert.equal(r.folder,'C:/Documents/QuickClip Exports');
 assert.equal(r.preset,'C:/installed/presets/9-16_30fps.epr');assert.ok(e.dirs.has(r.folder));assert.equal(r.usedDefaults,true);
});
test('existing valid settings are preserved on upgrade',()=>{
 const e=env(),r=e.call('bootstrap','C:/out','C:/preset.epr');assert.equal(r.folder,'C:/out');assert.equal(r.preset,'C:/preset.epr');assert.equal(r.usedDefaults,false);
});
test('missing old paths fall back to installed preset and current Documents folder',()=>{
 const e=env(),r=e.call('bootstrap','D:/old pc','C:/old-user/old.epr');assert.equal(r.ok,true);assert.equal(r.folder,'C:/Documents/QuickClip Exports');assert.equal(r.preset,'C:/installed/presets/9-16_30fps.epr');
});
test('preset lookup supports a different installation path and Unicode user folders',()=>{
 const e=env({extensionFile:'D:/Users/새 사용자/CEP/QuickClip/host.jsx',documents:'E:/문서'});
 const r=e.call('bootstrap','','');assert.equal(r.preset,'D:/Users/새 사용자/CEP/QuickClip/presets/9-16_30fps.epr');assert.equal(r.folder,'E:/문서/QuickClip Exports');
});
test('missing bundled preset produces an actionable error without export',()=>{
 const e=env({missingBundled:true});assert.equal(e.call('bootstrap','','').ok,false);assert.equal(e.submitted.length,0);
});
test('existing malformed custom preset is reported instead of silently replaced',()=>{
 const e=env();e.files.set('C:/preset.epr','invalid');const r=e.call('bootstrap','C:/out','C:/preset.epr');
 assert.equal(r.ok,true);assert.equal(r.preset,'C:/preset.epr');assert.match(r.presetWarning,/\.epr/);
 assert.equal(e.call('enqueue','C:/out',r.preset,'{counter}',1,{mode:'file'}).ok,false);
 assert.equal(e.submitted.length,0);
});

function frameSize(text){
 const params=Array.from(text.matchAll(/<ExporterParam\b[^>]*>([\s\S]*?)<\/ExporterParam>/g),m=>m[1]);
 return ['ADBEVideoWidth','ADBEVideoHeight'].map(id=>{
  const block=params.find(param=>param.includes('<ParamIdentifier>'+id+'</ParamIdentifier>'));
  assert.ok(block); return Number(block.match(/<ParamValue>(\d+)<\/ParamValue>/)[1]);
 });
}
for(const [mode,width,height] of [['landscape',1920,1080],['portrait',1080,1920],['custom',1080,1350],['custom',2048,858]]){
 test(mode+' freezes '+width+'x'+height+' in every AME job',()=>{
  const e=env(),profile={mode,width:String(width),height:String(height)};
  assert.equal(e.call('validate','C:/out','missing.epr','{clip}',profile).ok,true);
  assert.equal(e.call('enqueue','C:/out','missing.epr','{clip}',1,profile).count,2);
  profile.width='400';profile.height='600';
  for(let i=0;i<2;i++){
   assert.equal(e.prepare().ok,true);
   const text=e.files.get(e.submitted[i].preset);
   assert.deepEqual(frameSize(text),[width,height]);
   assert.ok(text.includes('<PresetName>QuickClip '+width+'x'+height+' 30fps</PresetName>'));
   assert.ok(text.includes('<ParamValue>8467200000</ParamValue>'));
  }
  assert.deepEqual(frameSize(e.files.get('C:/installed/presets/9-16_30fps.epr')),[1080,1920]);
 });
}
for(const major of [25,26]){
 test('sequence uses the exact adaptive-high video settings for Premiere '+major,()=>{
  const e=env({version:major+'.4.1'});
  const preset=e.files.get(SYSTEM(2000+major)+'/4E49434B_48323634/01 - Match Source - High bitrate.epr');
  assert.ok(preset.includes('9bb57b43-b3d1-448f-bdb0-4c5e3dcf9749'));assert.ok(preset.includes('Adobe '+(2000+major)));
  assert.ok(preset.includes('Match Source - Adaptive High Bitrate'));
  assert.equal(e.call('enqueue','C:/out','','{counter}',1,{mode:'sequence',width:'2',height:'3'}).count,2);
  assert.equal(e.prepare().ok,true);
  const text=e.files.get(e.submitted[0].preset);
  assert.ok(text.includes('<DoCaptions>false</DoCaptions>'));
  const withoutCaptionSetting=s=>s.replace(/<DoCaptions>[^<]*<\/DoCaptions>/g,'');
  assert.equal(withoutCaptionSetting(text),withoutCaptionSetting(preset));
 });
}
test('missing Adobe Match Source system preset is an actionable error, never a silent fallback',()=>{
 const e=env({missingMatchSource:true}),profile={mode:'sequence'};
 const r=e.call('validate','C:/out','','{clip}',profile);assert.equal(r.ok,false);assert.match(r.error,/Match Source/);assert.match(r.error,/EPR/);
 assert.equal(e.call('enqueue','C:/out','','{clip}',1,profile).ok,false);assert.equal(e.project.sequences.length,1);
 const other=env({version:'25.0'});other.files.delete(SYSTEM(2025)+'/4E49434B_48323634/01 - Match Source - High bitrate.epr');
 assert.equal(other.call('validate','C:/out','','{clip}',profile).ok,false,'a different Adobe generation is not used for Match Source');
});
test('invalid custom sizes stop save and export before snapshot or AME',()=>{
 const e=env();
 for(const [width,height] of [['','1080'],['1920','0'],['-12','24'],['32.5','1920'],['1e3','1920'],
    ['123','456'],['24','1351'],['14','24'],['16386','512'],['1024','8194'],['Infinity','32'],['1080','12px']]){
  const profile={mode:'custom',width,height};
  assert.equal(e.call('validate','C:/out','','{clip}',profile).ok,false);
  assert.equal(e.call('enqueue','C:/out','','{clip}',1,profile).ok,false);
 }
 assert.equal(e.project.sequences.length,1);assert.equal(e.launches.length,0);assert.equal(e.status().jobs.length,0);
});
test('malformed profile or broken template cannot silently export a different frame size',()=>{
 const e=env(), p='C:/installed/presets/9-16_30fps.epr';
 assert.equal(e.call('validate','C:/out','','{clip}',{mode:'unknown'}).ok,false);
 e.files.set(p,e.files.get(p).replace('ADBEVideoWidth','OtherField'));
 assert.equal(e.call('enqueue','C:/out','','{clip}',1,{mode:'landscape'}).ok,false);
 assert.equal(e.status().jobs.length,0);
});
test('batch preset copies survive switching presets between submissions',()=>{
 const e=env();
 assert.equal(e.call('enqueue','C:/out','','{clip}',1,{mode:'portrait'}).ok,true);
 assert.equal(e.call('enqueue','C:/out','','{clip}',3,{mode:'custom',width:1280,height:720}).ok,true);
 for(let i=0;i<4;i++)assert.equal(e.prepare().ok,true);
 assert.deepEqual(e.submitted.map(s=>frameSize(e.files.get(s.preset))),[[1080,1920],[1080,1920],[1280,720],[1280,720]]);
 assert.equal(new Set(e.submitted.map(s=>s.preset)).size,4);
});

function capture(e,mode='first',pattern='{clip}_{counter}') { return e.call('enqueueCapture',mode,'C:/out',pattern,8); }
function deselect(e){for(const tracks of [e.original.videoTracks,e.original.audioTracks])for(const track of tracks)for(const c of track.clips)c._selected=false;}
test('first-frame capture isolates each overlapping video, ignores audio-only selections, and exports one frame',()=>{
 const e=env(),before=originalState(e.original);e.original.audioTracks[1].clips[0]._selected=true;
 const afterSelection=originalState(e.original);const r=capture(e);assert.equal(r.ok,true);assert.equal(r.count,2);assert.equal(r.nextCounter,10);
 assert.equal(e.prepare().ok,true);assert.equal(e.prepare().ok,true);
 for(const [i,s] of e.direct.entries()){
  assert.equal(s.seq.inMark,10);assert.ok(Math.abs(s.seq.outMark-(10+1/30))<1e-10);
  assert.match(s.out,/_first.png$/);assert.match(s.presetText,/<DoAudio>false/);
  assert.equal(s.seq.videoTracks[i].clips[0].disabled,false);
  assert.equal(s.seq.videoTracks[1-i].clips[0].disabled,true);
  for(const track of s.seq.audioTracks)for(const c of track.clips)assert.equal(c.disabled,true);
 }
 assert.equal(originalState(e.original),afterSelection);assert.equal(e.project.activeSequence,e.original);
});
test('first frame means the trimmed timeline start, never source media time zero',()=>{
 const e=env();e.original.videoTracks[0].clips[1]._selected=true;assert.equal(capture(e).count,3);
 e.prepare();e.prepare();e.prepare();const s=e.direct[2].seq;
 assert.equal(s.inMark,20);assert.ok(Math.abs(s.outMark-(20+1/30))<1e-10);
 assert.equal(s.videoTracks[0].clips[1].inPoint.seconds,20);
});
test('current frame needs no selected clips and preserves the visible composite and caption export setting',()=>{
 const e=env({currentCapture:true});deselect(e);e.original.playhead=11.5;
 e.original.videoTracks[0].clips[1].disabled=true;const before=originalState(e.original);
 const r=capture(e,'current');assert.equal(r.ok,true);assert.equal(r.count,1);assert.equal(e.prepare().ok,true);
 const s=e.direct[0];assert.equal(s.seq.inMark,11.5);assert.ok(Math.abs(s.seq.outMark-(11.5+1/30))<1e-10);
 assert.equal(s.seq.videoTracks[0].clips[0].disabled,false);assert.equal(s.seq.videoTracks[1].clips[0].disabled,false);
 assert.equal(s.seq.videoTracks[0].clips[1].disabled,true);assert.match(s.out,/_frame.png$/);
 assert.equal(originalState(e.original),before);assert.equal(e.project.activeSequence,e.original);
});
test('current capture freezes the clicked playhead and composite even when original changes before handoff',()=>{
 const e=env({currentCapture:true});e.original.playhead=10.25;assert.equal(capture(e,'current').ok,true);
 e.original.playhead=30;e.original.videoTracks[1].clips[0].disabled=true;e.prepare();
 assert.ok(Math.abs(e.direct[0].seq.inMark-(308/30))<1e-10);
 assert.equal(e.direct[0].seq.videoTracks[1].clips[0].disabled,false);assert.equal(e.original.playhead,30);
});
test('one-frame ranges follow 23.976, 25, 29.97, 50 and 59.94 fps sequence timebase',()=>{
 for(const rate of [[24000,1001],[25,1],[30000,1001],[50,1],[60000,1001]]){
  const frameTicks=T*rate[1]/rate[0],e=env({timebase:frameTicks,currentCapture:true});
  e.original.playhead=123*frameTicks/T;assert.equal(capture(e,'current').ok,true);assert.equal(e.prepare().ok,true);
  const s=e.direct[0].seq;assert.ok(Math.abs(s.inMark-123*frameTicks/T)<1e-10);assert.ok(Math.abs((s.outMark-s.inMark)-frameTicks/T)<1e-10);
 }
});
test('last sequence frame is supported and end-of-sequence playhead is rejected before cloning',()=>{
 const e=env({currentCapture:true});e.original.playhead=60-1/30;assert.equal(capture(e,'current').ok,true);assert.equal(e.prepare().ok,true);assert.equal(e.direct[0].seq.outMark,60);
 const x=env();x.original.playhead=60;assert.equal(capture(x,'current').ok,false);assert.equal(x.project.sequences.length,1);
});
test('audio-only first-frame capture and missing selection do not create blank images',()=>{
 const e=env();deselect(e);e.original.audioTracks[0].clips[0]._selected=true;
 assert.equal(capture(e).ok,false);assert.equal(e.project.sequences.length,1);
 deselect(e);assert.equal(capture(e).ok,false);assert.equal(e.direct.length,0);
});
test('capture derives a single-frame PNG preset from the installed Adobe PNG preset without changing it',()=>{
 const e=env({version:'25.2'});e.files.delete('C:/preset.epr');const p=SYSTEM(2026)+'/3F3F3F3F_504E4720/PNG Sequence (Match Source).epr',original=e.files.get(p);
 assert.equal(capture(e).ok,true);assert.equal(e.prepare().ok,true);assert.equal(e.files.get(p),original);
 const used=e.direct[0].presetText,blocks=used.match(/<ExporterParam\b[^>]*>[\s\S]*?<\/ExporterParam>/g);
 assert.match(blocks.find(b=>b.includes('ADBEStillSequence')),/<ParamValue>false/);
 assert.match(original,/ADBEStillSequence<\/ParamIdentifier>/);assert.match(blocks.find(b=>b.includes('ADBEStillSequence')),/false/);
 assert.match(used,/<ParamIdentifier>ADBEVideoMatchSource<\/ParamIdentifier>/);assert.match(used,/<PresetName>QuickClip PNG \(Match Source\)<\/PresetName>/);
 assert.match(used,/<DoCaptions>false<\/DoCaptions>/);
});
test('an unrecognized PNG system preset is rejected instead of rendering an image sequence',()=>{
 const e=env(),p=SYSTEM(2026)+'/3F3F3F3F_504E4720/PNG Sequence (Match Source).epr';
 e.files.set(p,e.files.get(p).replace('ADBEStillSequence','SomethingElse'));assert.equal(capture(e).ok,false);assert.equal(e.project.sequences.length,1);
});
test('missing PNG preset, wrong exporter, invalid rate or absent active sequence reject capture',()=>{
 const a=env({missingPng:true});assert.equal(capture(a).ok,false);assert.equal(a.project.sequences.length,1);
 const b=env({captureExt:'mp4'});capture(b);assert.equal(b.prepare().ok,false);assert.equal(b.submitted.length,0);
 const c=env();c.original.timebase='0';assert.equal(capture(c).ok,false);
 const d=env();d.project.activeSequence=null;assert.equal(capture(d,'current').ok,false);assert.equal(d.status().canCaptureCurrent,false);
});
test('current-frame capture also validates snapshot identity before handing off',()=>{
 const e=env({badClone:true,currentCapture:true});capture(e,'current');assert.equal(e.prepare().ok,false);assert.equal(e.direct.length,0);
});
test('direct PNGs do not overwrite and clean temporary sources immediately on completion',()=>{
 const e=env();e.files.set('C:/out/same_first.png','existing');capture(e,'first','same');e.prepare();e.prepare();
 assert.notEqual(e.direct[0].out,e.direct[1].out);assert.notEqual(e.direct[0].out,'C:/out/same_first.png');
 const id=e.direct[0].seq.sequenceID;assert.ok(e.deleted.includes(id));assert.equal(e.status().jobs[0].state,'done');assert.equal(e.files.get('C:/out/same_first.png'),'existing');
});

test('CEP supplied installation root resolves captures and helper independently of JSX fileName',()=>{
 const e=env();e.files.set('D:/Other User/QuickClip/host.jsx',code);
 e.files.set('D:/Other User/QuickClip/helper/current.json','{"path":"helper/abcdef012345/QuickClipMenu.exe","sha256":"x","sourceSha256":"y"}');e.files.set('D:/Other User/QuickClip/helper/abcdef012345/QuickClipMenu.exe','MZ');
 const r=e.call('bootstrap','C:/out','C:/preset.epr','D:/Other User/QuickClip');assert.equal(r.ok,true);assert.equal(r.menuExe,'D:/Other User/QuickClip/helper/abcdef012345/QuickClipMenu.exe');assert.equal(capture(e).ok,true);assert.equal(e.prepare().ok,true);
});
test('helper pointer is validated: missing, malformed or path-escaping entries never start a program',()=>{
 assert.equal(env({missingHelper:true}).call('bootstrap','C:/out','C:/preset.epr').menuExe,'');
 for(const bad of ['{"path":"../evil.exe"}','{"path":"helper/0123456789ab/../../x/QuickClipMenu.exe"}','{"path":"C:/Windows/notepad.exe"}','not json']){
  const e=env();e.files.set('C:/installed/helper/current.json',bad);assert.equal(e.call('bootstrap','C:/out','C:/preset.epr').menuExe,'');
 }
 const gone=env();gone.files.delete('C:/installed/helper/0123456789ab/QuickClipMenu.exe');assert.equal(gone.call('bootstrap','C:/out','C:/preset.epr').menuExe,'');
});
test('invalid explicit installed root fails with no export',()=>{const e=env();assert.equal(e.call('bootstrap','C:/out','C:/preset.epr','C:/missing').ok,false);assert.equal(e.direct.length,0);});

test('captures never launch AME, enqueue encoder jobs, bind events or start its queue',()=>{
 const e=env();capture(e);e.prepare();e.prepare();assert.equal(e.direct.length,2);assert.equal(e.submitted.length,0);assert.equal(e.launches.length,0);assert.equal(e.starts.length,0);assert.equal(e.binds.length,0);
});
test('direct capture verifies a PNG file, not just the API return string',()=>{
 for(const options of [{noDirectOutput:true},{badPng:true},{directThrow:true}]){const e=env(options);capture(e);assert.equal(e.prepare().ok,false);assert.equal(e.status().jobs[0].state,'failed');assert.equal(e.submitted.length,0);assert.equal(e.project.activeSequence,e.original);}
});
