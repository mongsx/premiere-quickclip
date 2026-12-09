(function(){
 'use strict';
 var native=window.__adobe_cep__,prefix='io.github.mongsx.quickclip.v8.';
 var service='io.github.mongsx.quickclip.panel',ui='io.github.mongsx.quickclip.ui';
 var buttons=['export','captureCurrent','captureFirst','save','browseFolder','browsePreset','openEncoder','openFolder','openLogs'];
 var labels=['status','menuStatus','selection','selectionDetail','summary'],fields=['folder','preset','pattern','presetMode','customWidth','customHeight'];
 function emit(type,data){
  if(!native||!native.dispatchEvent)return false;
  try{native.dispatchEvent({type:prefix+type,scope:'APPLICATION',appId:'PPRO',extensionId:native.getExtensionId(),data:JSON.stringify(data)});return true;}catch(_){return false;}
 }
 function listen(type,source,handler){
  if(!native||!native.addEventListener)return;
  native.addEventListener(prefix+type,function(event){
   if(!event||event.extensionId!==source||event.appId&&event.appId!=='PPRO')return;
   try{var data=typeof event.data==='string'?JSON.parse(event.data):event.data;if(data&&typeof data==='object')handler(data);}catch(_){}
  },null);
 }
 function open(id){if(native&&native.requestOpenExtension)native.requestOpenExtension(id,'');}
 window.QuickClipBridge={emit:emit,listen:listen,open:open,service:service,ui:ui,buttons:buttons,labels:labels,fields:fields};
}());
