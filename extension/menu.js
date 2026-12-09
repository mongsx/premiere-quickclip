(function(){
 'use strict';
 var folder='',timer=null,api=null,onCommand=null,getState=null,report=null,pid=null,launchedAt=0;
 function note(s){if(report)report(s);}
 function poll(){
  if(!folder||!api)return;
  var state=getState(),beat=api.fs.writeFile(folder+'/heartbeat.txt',Date.now()+'|'+(state.available?'ready':'busy'));
  if(beat.err!==0){note('Alt+우클릭 연결 파일을 쓰지 못했습니다.');return;}
  var status=api.fs.readFile(folder+'/helper-status.txt');
  if(status.err===0){var parts=status.data.split('|');note(parts[0]==='ready'?(Math.abs(Date.now()-Number(parts[1]))<3000?'Alt + 우클릭 메뉴 연결됨':'메뉴 프로그램 응답이 없습니다. 프리미어를 다시 실행하세요.'):status.data);}
  else if(Date.now()-launchedAt>5000)note('메뉴 프로그램의 연결 응답이 없습니다. 프리미어를 다시 실행하세요.');
  if(!state.idle)return;
  var requestPath=folder+'/request.json',result=api.fs.readFile(requestPath);if(result.err!==0)return;
  if(api.fs.deleteFile(requestPath).err!==0){note('메뉴 요청을 처리하지 못했습니다.');return;}
  var r;try{r=JSON.parse(result.data);}catch(_){note('잘못된 메뉴 요청입니다.');return;}
  if(!r||['clip','current','first','settings'].indexOf(r.command)<0||typeof r.issuedAt!=='number'||!isFinite(r.issuedAt)||Math.abs(Date.now()-r.issuedAt)>3000){note('메뉴 요청이 만료됐습니다. 다시 선택하세요.');return;}
  if(!state.available){note('다른 작업을 전달 중입니다. 잠시 후 다시 실행하세요.');return;}
  onCommand(r.command);
 }
 function start(info,callback,state,message){
  if(timer!==null){clearInterval(timer);timer=null;}
  report=message;api=window.cep;onCommand=callback;getState=state;folder=info.menuFolder;
  if(!folder||!info.menuExe||!api||!api.fs||!api.process){note('Alt+우클릭 연결을 사용할 수 없습니다. 업데이트 후 프리미어를 다시 실행하세요.');return;}
  api.fs.deleteFile(folder+'/request.json');
  api.fs.writeFile(folder+'/heartbeat.txt',Date.now()+'|ready');launchedAt=Date.now();
  try{var launched=api.process.createProcess(info.menuExe,folder);if(launched.err!==0){note('Alt+우클릭 프로그램 실행 실패 ('+launched.err+'). update.cmd로 다시 설치하세요.');return;}pid=launched.data;note('Alt+우클릭 메뉴 연결 중…');}
  catch(e){note('Alt+우클릭 프로그램 실행 실패: '+e.message);return;}
  timer=setInterval(poll,200);
 }
 window.QuickClipMenu={start:start};
}());
