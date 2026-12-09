/* Visible view only: closing this extension never stops the background engine. */
(function(){
 'use strict';
 var bus=window.QuickClipBridge,$=function(id){return document.getElementById(id);};
 var last=0,started=Date.now(),counter=0,client=String(Date.now())+'-'+Math.random().toString(36).slice(2);
 var pending='',sentAt=0,serverFields={},serverButtons={},lastSeq=0,session='',settingsOpen=false,settingsRequest=0;
 function disable(){bus.buttons.forEach(function(id){$(id).disabled=true;});}
 function fail(text){disable();$('status').textContent=text;$('status').className='error';}
 function request(){bus.emit('request',{kind:'hello'});}
 bus.listen('state',bus.service,function(s){
  if(typeof s.at!=='number'||Math.abs(Date.now()-s.at)>5000||!s.labels||!s.buttons||!s.fields)return;
  if(typeof s.session!=='string')return;if(s.session!==session){session=s.session;lastSeq=0;serverFields={};settingsRequest=0;settingsOpen=false;}
  if(typeof s.seq!=='number'||s.seq<=lastSeq)return;
  lastSeq=s.seq;last=Date.now();
  if(pending&&s.ack===pending)pending='';
  bus.labels.forEach(function(id){var v=s.labels[id];if(v&&typeof v.text==='string'){$(id).textContent=v.text;$(id).className=typeof v.style==='string'?v.style:'';}});
  bus.fields.forEach(function(id){
   var value=s.fields[id];if(typeof value!=='string')return;
   // Keep unsaved typing through status refreshes.
   if(serverFields[id]!==value){$(id).value=value;serverFields[id]=value;}
  });
  showPresetFields();
  bus.buttons.forEach(function(id){var v=s.buttons[id];if(!v)return;serverButtons[id]=!!v.disabled;$(id).disabled=!!pending||!!v.disabled;if(typeof v.text==='string')$(id).textContent=v.text;});
  if((s.settingsOpen&&!settingsOpen)||s.settingsRequest>settingsRequest)$('settings').open=true;
  settingsOpen=!!s.settingsOpen;settingsRequest=s.settingsRequest||0;
 });
 function showPresetFields(){
  var mode=$('presetMode').value;
  $('customSize').hidden=mode!=='custom';
  $('filePreset').hidden=mode!=='file';
  $('fileOption').hidden=mode!=='file'&&!$('preset').value;
 }
 $('presetMode').onchange=showPresetFields;
 showPresetFields();
 bus.buttons.forEach(function(id){$(id).onclick=function(){
  if(pending||$(id).disabled||Date.now()-last>5000)return;
  pending=client+'-'+(++counter);sentAt=Date.now();disable();
  var draft={};bus.fields.forEach(function(k){draft[k]=$(k).value;});
  if(!bus.emit('request',{kind:'click',id:pending,at:sentAt,button:id,fields:draft})){
   pending='';fail('QuickClip 요청을 전달하지 못했습니다. 프리미어를 다시 실행하세요.');
  }
 };});
 disable();$('status').textContent='백그라운드 QuickClip에 연결하는 중…';
 try{bus.open(bus.service);}catch(_){fail('백그라운드 QuickClip을 열지 못했습니다. update.cmd로 다시 설치하세요.');}
 request();
 setInterval(function(){
  request();
  if(pending&&Date.now()-sentAt>15000){
   // Never replay an unacknowledged export against a changed selection.
   fail('요청 응답을 확인하지 못했습니다. 중복 실행하지 않습니다. 출력 폴더와 AME를 확인한 뒤 이 창을 다시 여세요.');
  }else if(Date.now()-(last||started)>7000)fail('백그라운드 QuickClip 연결이 없습니다. 프리미어를 다시 실행하세요.');
 },1000);
}());
