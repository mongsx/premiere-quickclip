(function(){
 'use strict';
 var $=function(id){return document.getElementById(id);},key='quickclip.settings.v1';
 var options={folder:'',preset:'',pattern:'{clip}_{date}_{time}_{counter}',counter:1,
  presetMode:'portrait',customWidth:'1920',customHeight:'1080'};
 var migrateProfile=true,draftFields=['folder','preset','pattern','presetMode','customWidth','customHeight'];
 var rpcBusy=false,ready=false,initialized=false,validSelection=false,lastSelection=0;
 var canCaptureCurrent=false,selectedVideo=0,sendKind='clip',captureDone=0;
 var sending=false,sentCount=0,sendError='',logPath='',connectionLost=false;
 function message(s,type){$('status').textContent=s;$('status').className=type||'';if(window.QuickClipService)window.QuickClipService.notify(s,type);}
 function updateButtons(){
  $('export').disabled=!ready||!validSelection||rpcBusy||sending;
  $('export').textContent=sending&&sendKind==='clip'?'Media Encoder로 전달 중…':'선택 클립 각각 내보내기 ↗';
  $('captureCurrent').disabled=!ready||!canCaptureCurrent||rpcBusy||sending;
  $('captureFirst').disabled=!ready||selectedVideo<1||rpcBusy||sending;
  ['save','browseFolder','browsePreset'].forEach(function(id){$(id).disabled=rpcBusy||sending;});
  ['openEncoder','openFolder','openLogs'].forEach(function(id){$(id).disabled=rpcBusy;});
 }
 function rpc(method,args,done,dialog){
  if(rpcBusy)return false;
  if(!window.__adobe_cep__){message('프리미어의 QuickClip 확장 패널에서 열어주세요.','error');return false;}
  rpcBusy=true;updateButtons();
  var warning=setTimeout(function(){
   connectionLost=true;
   message(dialog?'파일 선택창에서 선택을 완료하거나 취소해주세요.':
    '프리미어 응답이 15초 이상 없습니다. 중복 출력은 요청하지 않습니다. 프리미어의 대화상자와 Media Encoder를 확인하세요.'+
    (logPath?'\n진단 로그: '+logPath:''),'error');
  },dialog?60000:15000);
  var encoded=(args||[]).map(function(x){return JSON.stringify(x).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');});
  try{
   window.__adobe_cep__.evalScript('QuickClipHost.'+method+'('+encoded.join(',')+')',function(raw){
    clearTimeout(warning);rpcBusy=false;var recovered=connectionLost;connectionLost=false;
    var r;try{r=JSON.parse(raw);}catch(e){r={ok:false,error:'프리미어 응답을 읽지 못했습니다. 업데이트 후 프리미어를 다시 실행해주세요. '+String(raw).slice(0,120)};}
    if(recovered)message('프리미어 응답이 복구됐습니다.');
    done(r);updateButtons();
   });
  }catch(e){clearTimeout(warning);rpcBusy=false;done({ok:false,error:String(e.message||e)});updateButtons();}
  return true;
 }
 function persist(){try{localStorage.setItem(key,JSON.stringify(options));}catch(e){message('설정을 저장하지 못했습니다: '+e.message,'error');}}
 function videoProfile(settings){
  var profile={mode:settings.presetMode};
  if(profile.mode==='custom'){profile.width=settings.customWidth;profile.height=settings.customHeight;}
  return profile;
 }
 function settings(){
  draftFields.forEach(function(k){$(k).value=options[k];});
  var names={landscape:'가로형 1920 × 1080 · 30 fps',portrait:'세로형 1080 × 1920 · 30 fps',
   sequence:'소스 일치 · 적응형 높은 비트레이트',custom:'사용자 지정 '+options.customWidth+' × '+options.customHeight+' · 30 fps',
   file:options.preset.split(/[\\/]/).pop()};
  $('summary').textContent='영상 프리셋 · '+names[options.presetMode]+'\n'+options.folder;
 }
 function refreshSelection(){
  rpc('selectionInfo',[],function(r){
   validSelection=!!r.ok;selectedVideo=r.ok?Number(r.video)||0:0;lastSelection=Date.now();
   $('selection').textContent=r.ok?r.label:'클립을 선택하세요';
   $('selectionDetail').textContent=r.ok?r.detail:r.error;
  });
 }
 function tick(){
  if(!initialized||rpcBusy)return;
  // Internal servicing keeps submission and temporary-source cleanup working.
  // Queue rows, render progress and history belong to Media Encoder.
  rpc('status',[],function(r){
   if(!r.ok){ready=false;message(r.error,'error');return;}
   ready=true;canCaptureCurrent=!!r.canCaptureCurrent;logPath=r.logPath||logPath;
   if(r.pending>0){
    sending=true;
    if(!sendError)message(sendKind==='clip'?'선택한 클립을 Media Encoder로 전달하고 있습니다.':'프리미어에서 PNG를 저장하고 있습니다.');
    rpc('prepareNext',[],function(result){
     if(result.ok&&result.captured)captureDone++;
     if(!result.ok){sendError=result.error;message(sendError,'error');}
     setTimeout(tick,0);
    });
   }else{
    if(sending){
     sending=false;
     if(sendKind==='clip')message(sendError?('일부 클립을 전달하지 못했습니다. '+sendError):(sentCount?sentCount+'개 클립을 Media Encoder로 전달했습니다.':'작업을 Media Encoder로 전달했습니다.'),sendError?'error':'success');
     else message(sendError?('PNG '+captureDone+'개 저장 · 일부 캡처 실패: '+sendError):('PNG '+captureDone+'개를 저장했습니다.'),sendError?'error':'success');
    }
    if(Date.now()-lastSelection>1500)refreshSelection();
   }
  });
 }
 function submitCaptureOrClips(mode,fromMenu){
  if(!ready||rpcBusy||sending)return;
  if(!fromMenu&&mode==='clip'&&!validSelection)return;
  if(!fromMenu&&mode==='clip'){
   var draftMode=$('presetMode').value;
   var sizeEdited=draftMode==='custom'&&(String(Number($('customWidth').value))!==options.customWidth||
    String(Number($('customHeight').value))!==options.customHeight);
   if(draftMode!==options.presetMode||sizeEdited||(draftMode==='file'&&$('preset').value!==options.preset)){
    message('변경한 프리셋을 적용하려면 [설정 저장]을 누른 뒤 내보내세요.','error');return;
   }
  }
  if(!fromMenu&&mode==='current'&&!canCaptureCurrent)return;
  if(!fromMenu&&mode==='first'&&selectedVideo<1)return;
  sendKind=mode;sending=true;sentCount=0;captureDone=0;sendError='';
  message(mode==='clip'?'선택한 클립을 준비합니다.':'PNG 캡처를 준비합니다.');updateButtons();
  var args=mode==='clip'?[options.folder,options.preset,options.pattern,options.counter,videoProfile(options)]:[mode,options.folder,options.pattern,options.counter];
  var sent=rpc(mode==='clip'?'enqueue':'enqueueCapture',args,function(r){
   if(!r.ok){sending=false;message(r.error,'error');return;}
   options.counter=r.nextCounter;sentCount=r.count;persist();tick();
  });
  if(!sent){sending=false;updateButtons();}
 }
 $('export').onclick=function(){submitCaptureOrClips('clip');};
 $('captureCurrent').onclick=function(){submitCaptureOrClips('current');};
 $('captureFirst').onclick=function(){submitCaptureOrClips('first');};
 $('save').onclick=function(){
  if(rpcBusy||sending)return;
  var mode=$('presetMode').value;
  var draft={folder:$('folder').value.trim(),preset:$('preset').value.trim(),pattern:$('pattern').value.trim()||'{clip}_{date}_{time}_{counter}',counter:options.counter,
   presetMode:mode,customWidth:mode==='custom'?$('customWidth').value.trim():options.customWidth,
   customHeight:mode==='custom'?$('customHeight').value.trim():options.customHeight};
  rpc('validate',[draft.folder,draft.preset,draft.pattern,videoProfile(draft)],function(r){
   if(!r.ok){message(r.error,'error');return;}
   if(mode==='custom'){draft.customWidth=String(Number(draft.customWidth));draft.customHeight=String(Number(draft.customHeight));}
   options=draft;persist();settings();message('출력 설정을 저장했습니다.','success');
  });
 };
 function choose(method,field){rpc(method,[],function(r){if(r.ok&&r.path)$(field).value=r.path;else if(!r.ok)message(r.error,'error');},true);}
 $('browseFolder').onclick=function(){choose('chooseFolder','folder');};
 $('browsePreset').onclick=function(){rpc('choosePreset',[],function(r){
  if(!r.ok){message(r.error,'error');return;}
  if(r.path){$('fileOption').hidden=false;$('preset').value=r.path;$('presetMode').value='file';}
 },true);};
 $('openFolder').onclick=function(){rpc('openFolder',[options.folder],function(r){if(!r.ok)message(r.error,'error');});};
 $('openEncoder').onclick=function(){rpc('openEncoder',[],function(r){if(!r.ok)message(r.error,'error');});};
 $('openLogs').onclick=function(){rpc('openLogs',[],function(r){if(!r.ok)message(r.error,'error');});};
 try{var saved=JSON.parse(localStorage.getItem(key)||'null');if(saved){
  ['folder','preset','pattern'].forEach(function(k){if(typeof saved[k]==='string')options[k]=saved[k];});
  if(['landscape','portrait','sequence','custom','file'].indexOf(saved.presetMode)!==-1){
   options.presetMode=saved.presetMode;migrateProfile=false;
  }
  ['customWidth','customHeight'].forEach(function(k){
   if(typeof saved[k]==='string'||typeof saved[k]==='number')options[k]=String(saved[k]);
  });
  if(Number.isFinite(saved.counter)&&saved.counter>0)options.counter=Math.floor(saved.counter);
 }}catch(_){}
 settings();message('출력 설정을 확인하는 중…');updateButtons();
 var bootstrapArgs=[options.folder,options.preset];
 try{if(window.__adobe_cep__&&window.__adobe_cep__.getSystemPath)bootstrapArgs.push(decodeURI(window.__adobe_cep__.getSystemPath('extension')).replace('file:///',''));}catch(e){message('설치 경로를 읽지 못했습니다: '+e.message,'error');return;}
 rpc('bootstrap',bootstrapArgs,function(r){
  if(!r.ok){message(r.error,'error');$('settings').open=true;return;}
  options.folder=r.folder;
  if(migrateProfile){
   options.presetMode=options.preset&&(r.presetWarning||!r.isBundled)?'file':'portrait';
   if(options.presetMode==='portrait')options.preset='';
  }
  if(options.preset&&!r.presetWarning)options.preset=r.preset;
  persist();settings();initialized=true;ready=true;
  if(r.presetWarning&&options.presetMode==='file'){$('settings').open=true;message(r.presetWarning,'error');}
  else message('클립을 선택하고 출력 버튼을 누르세요.');
  if(window.QuickClipMenu)window.QuickClipMenu.start(r,function(mode){
   if(mode==='settings'){
    $('settings').open=true;
    if(window.QuickClipService)window.QuickClipService.openSettings();
    return;
   }
   submitCaptureOrClips(mode,true);
  },function(){return {available:initialized&&ready&&!sending,idle:!rpcBusy};},function(text){$('menuStatus').textContent=text;});
  tick();
 });
 setInterval(tick,1500);
 document.addEventListener('visibilitychange',function(){if(!rpcBusy)tick();});
 window.addEventListener('focus',function(){lastSelection=0;});
}());
