/* QuickClip 0.9.0 — ES3 / Adobe CEP. Background AME exports, one video per job. */
var QuickClipHost = (typeof QuickClipHost !== 'undefined' && QuickClipHost.version === '0.9.0') ? QuickClipHost : (function () {
    var jobs = [], batches = [], early = {}, capturing = false, bound = false, serial = 0, busy = false;
    var session = String(new Date().getTime()), logPath = '', logWarning = '';
    var extensionPath = new File($.fileName).parent.fsName;
    function now() { return new Date().getTime(); }
    function quote(s) {
        return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\x00-\x1f\u2028\u2029]/g, function (c) {
            return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4);
        }) + '"';
    }
    function json(v) {
        if (v === null || v === undefined) return 'null';
        if (typeof v === 'string') return quote(v);
        if (typeof v === 'number') return isFinite(v) ? String(v) : 'null';
        if (typeof v === 'boolean') return v ? 'true' : 'false';
        var a = [], k, i;
        if (v instanceof Array) { for (i = 0; i < v.length; i++) a.push(json(v[i])); return '[' + a.join(',') + ']'; }
        for (k in v) if (v.hasOwnProperty(k)) a.push(quote(k) + ':' + json(v[k]));
        return '{' + a.join(',') + '}';
    }
    function wrap(fn) { try { return json(fn()); } catch (e) { return json({ok:false,error:String(e.message || e)}); } }
    function fail(s) { throw new Error(s); }
    function log(type, data) {
        try {
            if (!logPath) {
                var dir = new Folder(Folder.userData.fsName + '/QuickClip/logs');
                var parent = new Folder(Folder.userData.fsName + '/QuickClip');
                if (!parent.exists && !parent.create()) throw Error('로그 폴더 생성 실패');
                if (!dir.exists && !dir.create()) throw Error('로그 폴더 생성 실패');
                logPath = dir.fsName + '/session_' + session + '.jsonl';
            }
            var f = new File(logPath); f.encoding = 'UTF-8';
            if (!f.open('a')) throw Error('로그 파일 쓰기 실패');
            try { f.writeln(json({time:now(),event:type,data:data})); } finally { f.close(); }
        } catch (e) { logWarning = String(e.message || e); }
    }
    function projectKey() {
        var p = app.project;
        return p ? String(p.documentID || (String(p.path) + ':' + String(p.rootItem.nodeId))) : '';
    }
    function eachClip(seq, fn) {
        var groups = [seq.videoTracks, seq.audioTracks], g, t, c;
        for (g=0;g<groups.length;g++) for(t=0;t<groups[g].numTracks;t++)
            for(c=0;c<groups[g][t].clips.numItems;c++) fn(groups[g][t].clips[c], g, t, c);
    }
    function sig(c) {
        return [String(c.start.ticks),String(c.end.ticks),String(c.inPoint.ticks),String(c.outPoint.ticks),
            String(c.name),c.projectItem ? String(c.projectItem.nodeId) : '',String(c.disabled)].join('|');
    }
    function lengthOf(c) { return c ? (typeof c.numItems === 'number' ? c.numItems : c.length) : 0; }
    function activeSequence() {
        var seq=app.project && app.project.activeSequence;
        if(!seq)fail('열려 있는 타임라인이 없습니다.');
        if(/^__QuickClip_/.test(seq.name))fail('원본 타임라인에서 실행하세요.');
        return seq;
    }
    function selected() {
        var seq = activeSequence();
        if (!seq) fail('열려 있는 타임라인이 없습니다.');
        if (/^__QuickClip_/.test(seq.name)) fail('원본 타임라인에서 클립을 선택하세요.');
        var items = seq.getSelection(), n = lengthOf(items), i, video = 0, audio = 0;
        if (!n) fail('타임라인에서 내보낼 클립을 선택하세요.');
        for (i=0;i<n;i++) {
            if (String(items[i].mediaType).toLowerCase() === 'video') video++;
            else if (String(items[i].mediaType).toLowerCase() === 'audio') audio++;
            else fail('영상·오디오·그래픽 클립만 선택하세요. 캡션과 전환 선택은 해제해주세요.');
        }
        return {seq:seq,video:video,audio:audio};
    }
    function inspect() {
        var info = selected(), records = {}, chosen = [], nodes = {}, consumed = {}, tasks = [];
        eachClip(info.seq, function(c,g,t,n) {
            var k = g+':'+t+':'+n, r = {key:k,clip:c,g:g,t:t,signature:sig(c)};
            records[k] = r.signature;
            if (typeof c.nodeId !== 'undefined') nodes[String(c.nodeId)] = r;
            if(c.isSelected()) chosen.push(r);
        });
        if (chosen.length !== info.video+info.audio) fail('선택 항목을 정확히 찾지 못했습니다.');
        function task(r) {
            var c=r.clip, keep={}; keep[r.key]=true;
            return {name:String(c.name),kind:r.g===0?'video':'audio',track:(r.g===0?'V':'A')+(r.t+1),
                start:c.start.seconds,end:c.end.seconds,keep:keep,audioCount:0,disabled:!!c.disabled};
        }
        for(var i=0;i<chosen.length;i++) if(chosen[i].g===0) {
            var r=chosen[i], j=task(r), linked=r.clip.getLinkedItems(), n=lengthOf(linked);
            for(var a=0;a<n;a++) {
                var match=nodes[String(linked[a].nodeId)];
                if(match && match.g===1 && match.clip.isSelected() && !match.clip.disabled) {
                    j.keep[match.key]=true; consumed[match.key]=true; j.audioCount++;
                }
            }
            tasks.push(j);
        }
        for(i=0;i<chosen.length;i++) if(chosen[i].g===1 && !consumed[chosen[i].key]) tasks.push(task(chosen[i]));
        tasks.sort(function(a,b){return a.start-b.start || (a.track<b.track?-1:1);});
        return {seq:info.seq,records:records,tasks:tasks};
    }
    // Adobe system presets are not redistributed with QuickClip. They are read at runtime from the
    // user's own Premiere Pro / Media Encoder installation and only private temporary copies are changed.
    var MATCH_SOURCE_ID = '9bb57b43-b3d1-448f-bdb0-4c5e3dcf9749', H264_TYPE = '1211250228';
    var PNG_SEQUENCE_ID = '60b0a48e-364c-405c-90a0-9a072898cc25', PNG_TYPE = '1347307296';
    function generation() {
        var major = parseInt(app.version, 10);
        return String(isFinite(major) && major >= 25 ? 2000 + major : 2026);
    }
    function presetRoots(year) {
        var roots = [], base = ($.getenv('ProgramFiles') || 'C:/Program Files') + '/Adobe/';
        try {
            if (typeof app.path === 'string' && app.path) {
                var appDir = /\.exe$/i.test(app.path) ? new File(app.path).parent.fsName : new Folder(app.path).fsName;
                roots.push(appDir + '/MediaIO/systempresets');
            }
        } catch (_) {}
        roots.push(base + 'Adobe Media Encoder ' + year + '/MediaIO/systempresets');
        roots.push(base + 'Adobe Premiere Pro ' + year + '/MediaIO/systempresets');
        return roots;
    }
    function matchesPreset(text, presetId, fileType) {
        return text.indexOf('<PresetID>' + presetId + '</PresetID>') >= 0 &&
            text.indexOf('<ExporterFileType>' + fileType + '</ExporterFileType>') >= 0;
    }
    function systemPreset(year, folderName, fileName, presetId, fileType) {
        var roots = presetRoots(year), i, j, f, text;
        for (i = 0; i < roots.length; i++) {
            f = new File(roots[i] + '/' + folderName + '/' + fileName);
            if (f.exists) {
                try { text = readPreset(f.fsName); if (matchesPreset(text, presetId, fileType)) return {path:f.fsName,text:text}; } catch (_) {}
            }
            var dir = new Folder(roots[i] + '/' + folderName);
            if (!dir.exists || typeof dir.getFiles !== 'function') continue;
            var list = dir.getFiles('*.epr') || [];
            for (j = 0; j < list.length; j++) {
                try { text = readPreset(list[j].fsName); if (matchesPreset(text, presetId, fileType)) return {path:list[j].fsName,text:text}; } catch (_) {}
            }
        }
        return null;
    }
    function matchSourcePreset() {
        var year = generation();
        var found = systemPreset(year, '4E49434B_48323634', '01 - Match Source - High bitrate.epr', MATCH_SOURCE_ID, H264_TYPE);
        if (!found) fail('Adobe ' + year + '의 H.264 "Match Source - Adaptive High Bitrate" 시스템 프리셋을 찾지 못했습니다. ' +
            '같은 버전의 Media Encoder를 설치하거나 [별도 EPR 파일 불러오기…]로 프리셋을 선택하세요.');
        return found;
    }
    function capturePresetText() {
        var year = generation(), years = [year, String(Number(year) - 1), String(Number(year) + 1)], found = null, i;
        for (i = 0; i < years.length && !found; i++)
            found = systemPreset(years[i], '3F3F3F3F_504E4720', 'PNG Sequence (Match Source).epr', PNG_SEQUENCE_ID, PNG_TYPE);
        if (!found) fail('Adobe Media Encoder/Premiere Pro의 "PNG Sequence (Match Source)" 시스템 프리셋을 찾지 못했습니다. ' +
            'PNG 캡처에는 Adobe 설치본의 이 프리셋이 필요합니다.');
        // Derive a single-frame PNG preset: turn off the still-sequence option on a private copy.
        var count = 0;
        var text = found.text.replace(/<ExporterParam\b[^>]*>[\s\S]*?<\/ExporterParam>/g, function (block) {
            if (!/<ParamIdentifier>ADBEStillSequence<\/ParamIdentifier>/.test(block)) return block;
            if (!/<ParamValue>(true|false)<\/ParamValue>/.test(block)) fail('PNG 시스템 프리셋 형식을 인식하지 못했습니다.');
            count++;
            return block.replace(/<ParamValue>(true|false)<\/ParamValue>/, '<ParamValue>false</ParamValue>');
        });
        if (count !== 1) fail('PNG 시스템 프리셋 형식을 인식하지 못했습니다.');
        return text.replace(/<PresetName>[^<]*<\/PresetName>/, '<PresetName>QuickClip PNG (Match Source)</PresetName>')
                   .replace(/<PresetComments>[^<]*<\/PresetComments>/, '<PresetComments>Single PNG frame at sequence resolution. Used with a one-frame In/Out range.</PresetComments>');
    }
    function helperExe() {
        var f = new File(extensionPath + '/helper/current.json');
        if (!f.exists) return '';
        f.encoding = 'UTF-8';
        if (!f.open('r')) return '';
        var s; try { s = f.read(); } finally { f.close(); }
        var m = /"path"\s*:\s*"(helper\/[0-9a-f]{12}\/QuickClipMenu\.exe)"/.exec(String(s));
        if (!m) return '';
        var exe = new File(extensionPath + '/' + m[1]);
        return exe.exists ? exe.fsName : '';
    }
    function captureInfo(mode) {
        var seq=activeSequence(), frameTicks=Number(seq.timebase), ticksPerSecond=254016000000;
        if(!isFinite(frameTicks)||frameTicks<=0)fail('시퀀스 프레임 정보를 읽지 못했습니다.');
        var records={},tasks=[],info,i,j,frame;
        if(mode==='current') {
            var position=seq.getPlayerPosition();
            var ticks=position ? Number(position.ticks) : NaN;
            if(!isFinite(ticks)||ticks<0)fail('현재 재생 헤드 위치를 읽지 못했습니다.');
            frame=Math.round(ticks/frameTicks);
            if(!isFinite(Number(seq.end)) || frame*frameTicks>=Number(seq.end))fail('시퀀스 안의 장면으로 재생 헤드를 옮겨주세요.');
            eachClip(seq,function(c,g,t,n){records[g+':'+t+':'+n]=sig(c);});
            tasks.push({name:String(seq.name),kind:'image',track:'',capture:'current',keep:{},
                start:frame*frameTicks/ticksPerSecond,end:(frame+1)*frameTicks/ticksPerSecond,audioCount:0,disabled:false});
        } else if(mode==='first') {
            info=inspect();records=info.records;
            for(i=0;i<info.tasks.length;i++)if(info.tasks[i].kind==='video') {
                j=info.tasks[i];frame=Math.round(j.start*ticksPerSecond/frameTicks);
                var key,keep={};for(key in j.keep)if(j.keep.hasOwnProperty(key)&&key.indexOf('0:')===0)keep[key]=true;
                j.keep=keep;j.kind='image';j.capture='first';j.audioCount=0;
                j.start=frame*frameTicks/ticksPerSecond;j.end=(frame+1)*frameTicks/ticksPerSecond;tasks.push(j);
            }
            if(!tasks.length)fail('첫 프레임을 캡처할 영상 클립을 선택하세요. 오디오만으로는 캡처할 수 없습니다.');
        } else fail('알 수 없는 캡처 방식입니다.');
        return {seq:seq,records:records,tasks:tasks};
    }
    function validateOutput(folder,pattern) {
        if(!folder || !new Folder(folder).exists) fail('저장 폴더를 확인하세요. 네트워크 드라이브라면 연결과 권한도 확인해주세요.');
        if(pattern && /\{[^}]+\}/.test(pattern.replace(/\{(clip|sequence|date|time|counter)\}/g,''))) fail('파일명에 지원하지 않는 토큰이 있습니다.');
    }
    function validate(folder,preset,pattern) {
        validateOutput(folder,pattern);
        if(!preset || !new File(preset).exists || !/\.epr$/i.test(preset)) fail('사용할 .epr 프리셋을 선택하세요.');
        return {ok:true};
    }

    function bundledPreset() {
        var f=new File(extensionPath+'/presets/9-16_30fps.epr');
        if(!f.exists)fail('동봉 프리셋을 찾지 못했습니다. install.cmd로 다시 설치해주세요.');
        readPreset(f.fsName);return f.fsName;
    }
    function customDimension(raw, label, max) {
        var input = String(raw).replace(/^\s+|\s+$/g, '');
        var value = Number(input);
        if (!/^[0-9]+$/.test(input) || value < 16 || value > max || value % 2 !== 0)
            fail(label + '에 16~' + max + ' 사이의 짝수 픽셀을 입력하세요.');
        return value;
    }
    function sizedPreset(text, width, height) {
        // Only this bundled, unlocked 30 fps H.264 template uses pixel overrides.
        var changed = {ADBEVideoWidth:0, ADBEVideoHeight:0};
        text = text.replace(/<ExporterParam\b[^>]*>[\s\S]*?<\/ExporterParam>/g, function (block) {
            var id = /<ParamIdentifier>(ADBEVideoWidth|ADBEVideoHeight)<\/ParamIdentifier>/.exec(block);
            if (!id) return block;
            var valueTag = /<ParamValue>[0-9]+<\/ParamValue>/;
            if (!valueTag.test(block) || /<ParamIsDisabled>true<\/ParamIsDisabled>/.test(block))
                fail('프리셋의 프레임 크기를 지정할 수 없습니다. update.cmd로 다시 설치하세요.');
            changed[id[1]]++;
            var value = id[1] === 'ADBEVideoWidth' ? width : height;
            return block.replace(valueTag, '<ParamValue>' + value + '</ParamValue>');
        });
        if (changed.ADBEVideoWidth !== 1 || changed.ADBEVideoHeight !== 1)
            fail('프리셋에서 너비와 높이를 확인하지 못했습니다. update.cmd로 다시 설치하세요.');
        var name = 'QuickClip ' + width + 'x' + height + ' 30fps';
        var guid = '5b497aa6-1038-4ed4-a718-' + pad(width.toString(16),6) + pad(height.toString(16),6);
        return text.replace(/<PresetName>[^<]*<\/PresetName>/, '<PresetName>'+name+'</PresetName>')
                   .replace(/<PresetID>[^<]*<\/PresetID>/, '<PresetID>'+guid+'</PresetID>');
    }
    function videoPresetText(folder, preset, pattern, profile) {
        var mode = profile ? profile.mode : 'file';
        var width, height;
        if (mode === 'sequence') {
            preset = matchSourcePreset().path;
        } else if (mode !== 'file') {
            if (mode === 'landscape') { width = 1920; height = 1080; }
            else if (mode === 'portrait') { width = 1080; height = 1920; }
            else if (mode === 'custom') {
                width = customDimension(profile.width, '너비', 16384);
                height = customDimension(profile.height, '높이', 8192);
            } else fail('영상 출력 프리셋을 다시 선택하세요.');
            preset = new File(extensionPath + '/presets/9-16_30fps.epr').fsName;
        }
        validate(folder, preset, pattern);
        var text = readPreset(preset);
        return width ? sizedPreset(text, width, height) : text;
    }
    function bootstrap(folder,preset,installedRoot) {
        if(app.setExtensionPersistent)app.setExtensionPersistent("io.github.mongsx.quickclip.panel",1);
        if(installedRoot){if(!new File(installedRoot+'/host.jsx').exists)fail('설치 경로를 확인하지 못했습니다. QuickClip을 다시 설치하세요.');extensionPath=new Folder(installedRoot).fsName;}
        var usedDefaults=false;
        if(!folder || !new Folder(folder).exists) {
            var dir=new Folder(Folder.myDocuments.fsName+'/QuickClip Exports');
            if(!dir.exists && !dir.create())fail('기본 저장 폴더를 만들지 못했습니다. 문서 폴더의 쓰기 권한을 확인하세요.');
            folder=dir.fsName;usedDefaults=true;
        }
        var missingPreset = !!preset && !new File(preset).exists, presetWarning = '';
        if(!preset || missingPreset) {preset=bundledPreset();usedDefaults=true;}
        try { readPreset(preset); }
        catch (e) { presetWarning = String(e.message || e); }
        if (missingPreset) presetWarning = '기존 .epr 파일을 찾지 못했습니다. 출력 설정에서 프리셋을 다시 선택하세요.';
        var isBundled = new File(preset).fsName.toLowerCase() ===
            new File(extensionPath+'/presets/9-16_30fps.epr').fsName.toLowerCase();
        var menuDir=new Folder(Folder.userData.fsName+'/QuickClip/menu_'+session);
        if(!menuDir.exists)menuDir.create();
        return {ok:true,folder:folder,preset:preset,isBundled:isBundled,presetWarning:presetWarning,
            usedDefaults:usedDefaults,menuFolder:menuDir.fsName,menuExe:helperExe()};
    }
    function clean(s) {
        s=String(s).replace(/[<>:"\/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').replace(/^\s+|\s+$/g,'');
        if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(s)) s='_'+s;
        return s || 'clip';
    }
    function pad(n,size){var s=String(n);while(s.length<size)s='0'+s;return s;}
    function nameFor(j,b,counter) {
        var d=new Date(b.created), tokens={clip:j.name.replace(/\.[^.]+$/,''),sequence:b.sourceName,
            date:d.getFullYear()+pad(d.getMonth()+1,2)+pad(d.getDate(),2),
            time:pad(d.getHours(),2)+pad(d.getMinutes(),2)+pad(d.getSeconds(),2),counter:pad(counter,3)};
        return clean(b.pattern.replace(/\{(clip|sequence|date|time|counter)\}/g,function(_,k){return tokens[k];})).slice(0,120).replace(/[. ]+$/g,'');
    }
    function reserved(path) {
        for(var i=0;i<jobs.length;i++) if((jobs[i].path && jobs[i].path.toLowerCase()===path.toLowerCase()) || (jobs[i].requestedPath && jobs[i].requestedPath.toLowerCase()===path.toLowerCase())) return true;
        return false;
    }
    function uniqueFile(folder,base,ext) {
        for(var i=0;i<10000;i++) {
            var f=new File(folder.fsName+'/'+base+(i?'_'+pad(i,3):'')+'.'+ext);
            if(!f.exists && !reserved(f.fsName)) {
                if(f.fsName.length>240) fail('출력 경로가 너무 깁니다. 짧은 폴더·파일명을 사용하세요.');
                return f;
            }
        }
        fail('중복 파일명이 너무 많습니다.');
    }
    function readPreset(path) {
        var f=new File(path);f.encoding='UTF-8';
        if(!f.open('r')) fail('프리셋을 읽지 못했습니다.');
        var s;try{s=f.read();}finally{f.close();}
        if(!/<PremiereData\b/.test(s)||!/<\/PremiereData>/.test(s)) fail('올바른 Adobe .epr 파일이 아닙니다.');
        return s;
    }
    function presetFor(b,j) {
        var s=b.presetText;
        // Work on a private copy; never change the user's preset.
        if(j.capture==='current') {
            // Preserve the composite, including caption export settings in the PNG preset.
        } else if(/<DoCaptions>[^<]*<\/DoCaptions>/.test(s)) s=s.replace(/<DoCaptions>[^<]*<\/DoCaptions>/g,'<DoCaptions>false</DoCaptions>');
        else s=s.replace('</PremiereData>','<DoCaptions>false</DoCaptions></PremiereData>');
        if(j.kind==='audio') {
            if(/<DoAudio>false<\/DoAudio>/.test(s)) fail('오디오 출력이 꺼진 프리셋입니다. 오디오 포함 프리셋을 선택하세요.');
            s=s.replace(/<DoVideo>[^<]*<\/DoVideo>/g,'<DoVideo>false</DoVideo>');
        }
        var f=uniqueFile(Folder.temp,'quickclip_'+session+'_'+j.id,'epr');f.encoding='UTF-8';
        if(!f.open('w')) fail('임시 프리셋을 저장하지 못했습니다.');
        try{if(!f.write(s))fail('임시 프리셋 쓰기 실패');}finally{f.close();}
        return f;
    }
    function cloneOnly(source) {
        var before={},i,candidates=[],list=app.project.sequences;
        for(i=0;i<list.numSequences;i++)before[String(list[i].sequenceID)]=true;
        source.clone();list=app.project.sequences;
        for(i=0;i<list.numSequences;i++)if(!before[String(list[i].sequenceID)])candidates.push(list[i]);
        if(candidates.length!==1)fail('새 임시 시퀀스를 식별하지 못했습니다.');
        if(String(candidates[0].sequenceID)===String(source.sequenceID))fail('원본 시퀀스를 보호하기 위해 중단했습니다.');
        return candidates[0];
    }
    function isolate(copy,b,j) {
        var actual={},clips=[],k;
        eachClip(copy,function(c,g,t,n){
            var key=g+':'+t+':'+n;actual[key]=sig(c);
            if(actual[key]!==b.records[key])fail('복제 시퀀스 구성이 달라 출력하지 않았습니다.');
            clips.push({clip:c,key:key});
        });
        for(k in b.records)if(b.records.hasOwnProperty(k)&&!actual.hasOwnProperty(k))fail('복제 시퀀스에서 클립이 누락됐습니다.');
        // Disable first. Even if another API cannot remove a particular item, no unrelated picture/audio may render.
        for(var i=0;i<clips.length;i++)if(j.capture!=='current'&&!j.keep[clips[i].key]){
            clips[i].clip.disabled=true;
            if(!clips[i].clip.disabled)fail('다른 클립을 제외하지 못했습니다.');
        }
        // Keep clip transforms/effects, speed, source trim, and linked selected audio at their original positions.
        copy.setInPoint(j.start);copy.setOutPoint(j.end);
        var tolerance=Number(copy.timebase)/254016000000/2;
        if(!isFinite(tolerance)||tolerance<=0)fail('시퀀스 프레임 정보를 읽지 못했습니다.');
        if(Math.abs(copy.getInPointAsTime().seconds-j.start)>tolerance || Math.abs(copy.getOutPointAsTime().seconds-j.end)>tolerance)
            fail('출력 범위를 정확히 설정하지 못했습니다.');
    }
    function findJob(id) { for(var i=0;i<jobs.length;i++)if(jobs[i].jobId===String(id))return jobs[i];return null; }
    function terminal(j){return /^(done|failed|canceled)$/.test(j.state);}
    function change(j,state,message){j.state=state;j.message=message||'';j.updated=now();log('job.'+state,{id:j.id,jobId:j.jobId,message:j.message,path:j.path});}
    function start(j) {
        if(terminal(j)||j.state==='encoding')return;
        j.startTries=(j.startTries||0)+1;j.lastStart=now();
        try{var code=app.encoder.startBatch();log('ame.startBatch',{id:j.id,result:code,attempt:j.startTries});}
        catch(e){j.message='AME 시작 응답 오류: '+String(e.message||e);log('ame.startError',{id:j.id,message:j.message});}
    }
    function event(type,id,value) {
        var j=findJob(id);
        if(!j){if(capturing){if(!early[String(id)])early[String(id)]=[];if(early[String(id)].length<256)early[String(id)].push({type:type,value:value});}return;}
        if(terminal(j))return;
        j.updated=now();
        if(type==='queued') { j.confirmed=true;if(j.state!=='encoding'){change(j,'queued','AME 대기열에 등록됨');start(j);} }
        if(type==='progress') {
            var p=Number(value);
            if(isFinite(p) && p>=0 && p<=100) {
                j.progressRaw=p;
                // Values <= 1 alone do not establish whether this host uses a fraction or percentage.
                // Keep an indeterminate indicator until a percent-scale value is observed.
                if(p>1)j.percentScale=true;
                if(j.percentScale)j.progress=Math.max(j.progress||0,Math.min(99,p));
            }
            j.state='encoding';j.message='출력 중';
            if(!j.started)j.started=now();
            if(!j.lastProgressLog||now()-j.lastProgressLog>1000){log('ame.progress',{id:j.id,jobId:j.jobId,raw:value});j.lastProgressLog=now();}
        }
        if(type==='complete') {
            var f=new File(value ? String(value) : j.path);
            if(f.exists&&f.length>0){j.path=f.fsName;j.progress=100;change(j,'done','출력 완료');}
            else change(j,'failed','AME 완료 응답이 왔지만 결과 파일을 확인하지 못했습니다. 저장 경로를 확인하세요.');
            j.finished=now();j.cleanup=true;
        }
        if(type==='error'||type==='canceled') {
            change(j,type==='error'?'failed':'canceled',type==='error'?String(value||'AME 출력 오류'):'AME에서 출력이 취소됐습니다.');
            j.finished=now();j.cleanup=true;
        }
    }
    function bind() {
        if(bound)return;
        app.encoder.bind('onEncoderJobQueued',function(id){event('queued',id);});
        app.encoder.bind('onEncoderJobProgress',function(id,p){event('progress',id,p);});
        app.encoder.bind('onEncoderJobComplete',function(id,path){event('complete',id,path);});
        app.encoder.bind('onEncoderJobError',function(id,msg){event('error',id,msg);});
        app.encoder.bind('onEncoderJobCanceled',function(id){event('canceled',id);});
        bound=true;log('ame.callbacksBound',{});
    }
    function removeCopy(copy,key,sourceId) {
        if(!copy)return true;
        if(projectKey()!==key)return false;
        if(String(copy.sequenceID)===String(sourceId))return false;
        var exists=false,list=app.project.sequences;
        for(var i=0;i<list.numSequences;i++)if(String(list[i].sequenceID)===String(copy.sequenceID))exists=true;
        if(!exists)return true;
        return !!app.project.deleteSequence(copy);
    }
    function cleanJob(j) {
        if(!j.cleanup)return;
        try {
            if(j.copy&&!removeCopy(j.copy,j.batch.projectKey,j.batch.sourceId)) {j.warning='임시 시퀀스 정리가 보류됐습니다.';return;}
            j.copy=null;
            if(j.preset){if(j.preset.exists&&!j.preset.remove()){j.warning='임시 프리셋 정리가 보류됐습니다.';return;}j.preset=null;}
            j.cleanup=false;j.warning='';log('job.cleaned',{id:j.id});
        }catch(e){j.warning='임시 파일 정리 오류: '+String(e.message||e);}
    }
    function cleanBatch(b) {
        if(!b.copy)return;
        for(var i=0;i<jobs.length;i++)if(jobs[i].batch===b&&/^(waiting|preparing)$/.test(jobs[i].state))return;
        try {if(removeCopy(b.copy,b.projectKey,b.sourceId))b.copy=null;}catch(e){log('batch.cleanupError',{id:b.id,error:String(e)});}
    }
    function enqueue(folder,preset,pattern,counter,captureMode,profile) {
        if(busy)fail('클립을 준비 중입니다. 잠시 기다려주세요.');
        busy=true;
        var b=null;
        try{
            // Freeze the resolved settings before cloning or starting an encoder job.
            var text;
            if (captureMode) {
                validateOutput(folder,pattern);
                text=capturePresetText();
            } else text=videoPresetText(folder,preset,pattern,profile);
            var info=captureMode?captureInfo(captureMode):inspect();
            b={id:'b'+(++serial),created:now(),projectKey:projectKey(),sourceId:info.seq.sequenceID,sourceName:info.seq.name,
                records:info.records,folder:folder,presetText:text,pattern:pattern||'{clip}_{date}_{time}_{counter}',copy:null};
            log('batch.snapshot.begin',{id:b.id,clips:info.tasks.length,source:b.sourceName});
            b.copy=cloneOnly(info.seq);b.copy.name='__QuickClip_snapshot_'+session+'_'+b.id;
            batches.push(b);
            for(var i=0;i<info.tasks.length;i++){
                var j=info.tasks[i];j.id='q'+(++serial);j.batch=b;j.state='waiting';j.created=now();j.updated=now();j.jobId='';
                j.path='';j.progress=null;j.counter=Math.max(1,Math.floor(Number(counter)||1))+i;j.message='클립 준비 대기';
                jobs.push(j);
            }
            log('batch.snapshot.ready',{id:b.id,clips:info.tasks.length});
            return {ok:true,count:info.tasks.length,nextCounter:Math.max(1,Math.floor(Number(counter)||1))+info.tasks.length};
        }catch(e){
            if(b&&b.copy)try{removeCopy(b.copy,b.projectKey,b.sourceId);}catch(_){}
            throw e;
        }finally{
            if(b&&projectKey()===b.projectKey)try{app.project.openSequence(b.sourceId);}catch(_){}
            busy=false;
        }
    }
    function prepareNext() {
        if(busy)return {ok:true,busy:true};
        var j=null;
        for(var i=0;i<jobs.length;i++)if(jobs[i].state==='waiting'){j=jobs[i];break;}
        if(!j)return {ok:true,idle:true};
        busy=true;var b=j.batch,submitted=false;
        try {
            change(j,'preparing','클립과 프리셋 준비 중');
            if(projectKey()!==b.projectKey)fail('원본 프로젝트가 닫혔습니다. 프로젝트를 다시 열고 선택해주세요.');
            if(j.disabled)fail('비활성화된 클립입니다. 원본에서 활성화한 뒤 다시 선택하세요.');
            if(!(j.end>j.start)||j.start<0||!isFinite(j.end))fail('클립의 시간 범위가 올바르지 않습니다.');
            if(!j.capture){bind();log('ame.launch.begin',{id:j.id});var launch=app.encoder.launchEncoder();log('ame.launch.return',{id:j.id,result:launch});}
            j.preset=presetFor(b,j);
            var ext=String(b.copy.getExportFileExtension(j.preset.fsName)).replace(/^\./,'').toLowerCase();
            if(j.capture ? ext!=='png' : !/^(mp4|mov|mxf|avi|m4v|mpg|mpeg|wmv|wav|mp3|aac|aif|aiff|m4a|flac)$/.test(ext))
                fail('단일 영상·오디오 파일 프리셋을 선택하세요. 이미지 시퀀스는 지원하지 않습니다.');
            var suffix=j.capture==='current'?'_frame':j.capture==='first'?'_first':'';
            j.path=uniqueFile(new Folder(b.folder),nameFor(j,b,j.counter)+suffix,ext).fsName;
            log('job.clone.begin',{id:j.id});j.copy=cloneOnly(b.copy);j.copy.name='__QuickClip_job_'+session+'_'+j.id;
            log('job.isolate.begin',{id:j.id});isolate(j.copy,b,j);
            if(j.capture) {
                change(j,'capturing','프리미어에서 PNG 저장 중');
                log('capture.direct.begin',{id:j.id,range:[j.start,j.end],path:j.path});
                var result=j.copy.exportAsMediaDirect(j.path,j.preset.fsName,1);
                log('capture.direct.return',{id:j.id,result:result});
                var output=new File(j.path);
                if(!output.exists||output.length<=8)fail('프리미어가 PNG 파일을 만들지 못했습니다. 저장 폴더와 진단 로그를 확인하세요.');
                output.encoding='BINARY';if(!output.open('r'))fail('저장한 PNG를 확인하지 못했습니다.');
                var signature;try{signature=output.read(8).substr(0,8);}finally{output.close();}
                if(signature!=='\x89PNG\r\n\x1a\n')fail('출력 파일이 올바른 PNG가 아닙니다. 진단 로그를 확인하세요.');
                j.progress=100;j.finished=now();change(j,'done','PNG 저장 완료');j.cleanup=true;cleanJob(j);
                return {ok:true,id:j.id,captured:true,path:j.path};
            }
            // A frozen, distinct sequence is kept alive until the corresponding AME terminal callback.
            change(j,'submitting','AME에 전달 중');
            log('ame.encodeSequence.begin',{id:j.id,range:[j.start,j.end],path:j.path,preset:j.preset.fsName});
            submitted=true;j.requestedPath=j.path;early={};capturing=true;
            var id;
            try{id=app.encoder.encodeSequence(j.copy,j.path,j.preset.fsName,1,0,0);}finally{capturing=false;}
            log('ame.encodeSequence.return',{id:j.id,jobId:id});
            if(id===undefined||id===null||id===false||String(id)===''||String(id)==='0'){submitted=false;fail('AME가 작업 ID를 반환하지 않았습니다. Media Encoder가 정상 실행되는지 확인하세요.');}
            j.jobId=String(id);j.submitted=now();j.state='submitted';j.message='AME 등록 확인 대기';
            var events=early[j.jobId]||[];early={};
            for(i=0;i<events.length;i++)event(events[i].type,j.jobId,events[i].value);
            if(!terminal(j)&&j.state!=='encoding')start(j);
            return {ok:true,id:j.id};
        } catch(e) {
            change(j,submitted?'unknown':'failed',String(e.message||e));
            if(submitted)j.message+=' · 전달 여부가 불확실합니다. 중복 출력 방지를 위해 AME 대기열을 확인하세요.';
            else {j.finished=now();j.cleanup=true;cleanJob(j);}
            return {ok:false,id:j.id,error:j.message};
        } finally {
            if(projectKey()===b.projectKey)try{app.project.openSequence(b.sourceId);}catch(_){}
            capturing=false;early={};cleanBatch(b);busy=false;
        }
    }
    function publicJob(j) {
        return {id:j.id,name:j.name,kind:j.kind,track:j.track,duration:j.end-j.start,audioCount:j.audioCount,state:j.state,
            progress:j.progress,progressRaw:j.progressRaw,path:j.path,jobId:j.jobId,message:j.message,warning:j.warning||'',
            created:j.created,updated:j.updated,started:j.started,finished:j.finished,stalled:!terminal(j)&&j.state!=='waiting'&&now()-j.updated>60000};
    }
    function status() {
        var out=[],pending=0;
        for(var i=0;i<jobs.length;i++){
            var j=jobs[i];
            cleanJob(j);
            if((j.state==='submitted'||j.state==='queued')&&(j.startTries||0)<3 && now()-(j.lastStart||j.submitted)>5000)start(j);
            if(j.state==='waiting')pending++;
            out.push(publicJob(j));
        }
        for(i=0;i<batches.length;i++)cleanBatch(batches[i]);
        var active=app.project&&app.project.activeSequence;
        return {ok:true,canCaptureCurrent:!!active&&!/^__QuickClip_/.test(active.name),version:'0.9.0',session:session,jobs:out,pending:pending,busy:busy,logPath:logPath,logWarning:logWarning};
    }
    log('session.start',{version:'0.9.0'});
    return {
        version:'0.9.0',
        bootstrap:function(f,p,r){return wrap(function(){return bootstrap(f,p,r);});},
        bundledPreset:function(){return wrap(function(){return {ok:true,path:bundledPreset()};});},
        selectionInfo:function(){return wrap(function(){var s=selected();return {ok:true,video:s.video,audio:s.audio,label:'영상 '+s.video+'개 · 오디오 '+s.audio+'개',detail:'영상마다 별도 파일 · 함께 선택한 연결 오디오 포함'};});},
        enqueue:function(f,p,n,c,profile){return wrap(function(){return enqueue(f,p,n,c,null,profile);});},
        enqueueCapture:function(m,f,n,c){return wrap(function(){return enqueue(f,'',n,c,m);});},
        prepareNext:function(){return wrap(prepareNext);},
        status:function(){return wrap(status);},
        validate:function(f,p,n,profile){return wrap(function(){videoPresetText(f,p,n,profile);return {ok:true};});},
        cancelWaiting:function(){return wrap(function(){var n=0;for(var i=0;i<jobs.length;i++)if(jobs[i].state==='waiting'){change(jobs[i],'canceled','전달 전 취소');jobs[i].finished=now();n++;}for(i=0;i<batches.length;i++)cleanBatch(batches[i]);return {ok:true,count:n};});},
        openEncoder:function(){return wrap(function(){bind();app.encoder.launchEncoder();return {ok:true};});},
        startQueue:function(){return wrap(function(){app.encoder.startBatch();log('ame.start.manual',{});return {ok:true};});},
        chooseFolder:function(){return wrap(function(){var f=Folder.selectDialog('QuickClip 저장 폴더');return {ok:true,path:f?f.fsName:''};});},
        choosePreset:function(){return wrap(function(){var f=File.openDialog('출력 프리셋 (.epr) 선택','*.epr',false);return {ok:true,path:f?f.fsName:''};});},
        defaultPreset:function(){return wrap(function(){return {ok:true,path:matchSourcePreset().path};});},
        openFolder:function(path){return wrap(function(){var f=new Folder(path);if(!path||!f.exists)fail('저장 폴더를 확인하세요.');if(!f.execute())fail('폴더를 열지 못했습니다.');return {ok:true};});},
        openLogs:function(){return wrap(function(){if(!logPath)fail(logWarning||'로그가 없습니다.');new File(logPath).parent.execute();return {ok:true};});},
        _test:{json:json,inspect:inspect,isolate:isolate,clean:clean,event:event,jobs:jobs,batches:batches}
    };
}());


