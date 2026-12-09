/* The invisible background extension owns settings, the menu and all host RPCs.
   Keep its extension ID and index.html path stable: CEP keys localStorage (saved settings) by them. */
(function(){
 'use strict';
 var bus=window.QuickClipBridge,$=function(id){return document.getElementById(id);};
 var lastContact=0,seen=[],errorText='',seq=0,settingsRequest=0,session=String(Date.now())+'-'+Math.random().toString(36).slice(2);
 function snapshot(ack){
  var data={at:Date.now(),session:session,seq:++seq,ack:ack||'',labels:{},buttons:{},fields:{},settingsOpen:!!$('settings').open,settingsRequest:settingsRequest};
  bus.labels.forEach(function(id){data.labels[id]={text:$(id).textContent,style:$(id).className};});
  bus.buttons.forEach(function(id){data.buttons[id]={text:$(id).textContent,disabled:!!$(id).disabled};});
  bus.fields.forEach(function(id){data.fields[id]=$(id).value;});
  return data;
 }
 function publish(ack){bus.emit('state',snapshot(ack));}
 function open(){bus.open(bus.ui);}
 bus.listen('request',bus.ui,function(r){
  lastContact=Date.now();
  if(r.kind==='hello'){publish();return;}
  if(r.kind!=='click'||typeof r.id!=='string'||r.id.length>100||seen.indexOf(r.id)>=0)return;
  if(typeof r.at!=='number'||!isFinite(r.at)||Math.abs(Date.now()-r.at)>3000)return;
  if(bus.buttons.indexOf(r.button)<0)return;
  seen.push(r.id);if(seen.length>100)seen.shift();
  var target=$(r.button);
  if(!target.disabled&&typeof target.onclick==='function'){
   // Panel export checks the displayed draft. Native-menu export always uses saved settings.
   if(['save','browseFolder','browsePreset','export'].indexOf(r.button)>=0&&r.fields){
    bus.fields.forEach(function(id){if(typeof r.fields[id]==='string'&&r.fields[id].length<=4096)$(id).value=r.fields[id];});
   }
   target.onclick();
  }
  publish(r.id);
 });
 // No UI subscription exists while the visible panel is closed.
 setInterval(function(){if(Date.now()-lastContact<3500)publish();},250);
 window.QuickClipService={
  open:open,
  openSettings:function(){settingsRequest++;open();publish();},
  notify:function(text,type){
   if(type==='error'){if(text!==errorText){errorText=text;open();}}else errorText='';
   if(Date.now()-lastContact<3500)publish();
  }
 };
}());
