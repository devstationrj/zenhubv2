(function(){
"use strict";
const root=document.querySelector("[data-meet]");if(!root)return;
const $=s=>root.querySelector(s),uid=Number(document.querySelector('meta[name="usuario-id"]').content),csrf=document.querySelector('meta[name="csrf-token"]').content,host=root.dataset.host==="1",url="/chat/reunioes/"+root.dataset.meet+"/acao/";
const sfu=root.dataset.sfu==="1",particular=root.dataset.private==="1";let pinned=null,activeSpeaker=null,joinedAt=0,clockTimer=0,lastCallState="";let room=null,page=0,publicados=new Map(),filaMidia=Promise.resolve();
let pipWindow=null,pipAnchor=null;let instance="",state=null,joined=false,busy=false,loop=0,polling=false,failures=0,actionBusy=false,epoch=0;
let mic=null,camera=null,share=null,inputCtx=null,gain=null,micTrack=null,outputId="",mutedSeq=0;
let recorder=null,recordCleanup=null,drawStroke=null,boardVer=-1;let arquivoApresentado=null,apresentacaoOcupada=false,ultimaPagina=null;
const peers=new Map(),tiles=new Map(),canvas=$("[data-board]"),ctx=canvas.getContext("2d");
const status=t=>$("[data-status]").textContent=t;
const btn=a=>$('[data-action="'+a+'"]');
function label(a,t,on){const b=btn(a);if(b){const text=b.querySelector("[data-label]");if(text)text.textContent=t;else b.textContent=t;b.title=t;b.setAttribute("aria-label",t);b.setAttribute("aria-pressed",String(!!on));}}
async function request(acao,dados={}){
 const r=await fetch(url,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"X-CSRF-Token":csrf,"X-Requested-With":"fetch"},body:new URLSearchParams({acao,dados:JSON.stringify(dados),instancia:instance})});
 if(r.status===204)return null;const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(d.erro||"Falha de comunicação."),{status:r.status});return d;
}
function tile(id,nome){
 if(tiles.has(id))return tiles.get(id);
 const box=document.createElement("div"),v=document.createElement("video"),span=document.createElement("span");
 box.className="zen-meet-tile";v.autoplay=true;v.playsInline=true;v.muted=id===uid;v.volume=Number($("[data-volume]").value);
 span.textContent=nome;const avatar=document.createElement("div");avatar.className="meet-avatar";avatar.textContent=(nome.trim().split(/\s+/).map(n=>n[0]).slice(0,2).join("")||"?").toUpperCase();const m=document.createElement("div");m.className="meet-tile-mic";m.textContent="Mic desligado";const pin=document.createElement("button");pin.type="button";pin.className="meet-pin";pin.textContent="Fixar";pin.setAttribute("aria-label","Fixar "+nome);pin.onclick=()=>{pinned=pinned===id?null:id;if(sfu)paginas();else layoutTiles();};box.classList.toggle("is-local",id===uid);box.append(avatar,v,span,m);if(!particular)box.append(pin);$("[data-videos]").append(box);tiles.set(id,{box,v,span,m,pin});v.onloadedmetadata=()=>layoutTiles();v.onplaying=()=>layoutTiles();layoutTiles();
 if(id!==uid&&outputId&&v.setSinkId)v.setSinkId(outputId).catch(()=>{});
 return tiles.get(id);
}
function selectedVideo(){return share?.getVideoTracks()[0]||camera?.getVideoTracks()[0]||null;}
function localPreview(){const t=tile(uid,"Você");const track=selectedVideo();t.v.srcObject=new MediaStream(track?[track]:[]);t.v.play().catch(()=>{});layoutTiles();}
async function syncTracks(){if(sfu){localPreview();const run=filaMidia.catch(()=>{}).then(syncSfu);filaMidia=run;await run;}else{for(const p of peers.values()){if(p.audio)await p.audio.sender.replaceTrack(micTrack?.enabled?micTrack:null);if(p.video)await p.video.sender.replaceTrack(selectedVideo());}localPreview();}if(joined)await request("midia",{camera:!!camera,microfone:!!micTrack,tela:!!share}).catch(()=>{});layoutTiles();}
async function syncSfu(){
 if(!room||!joined)return;
 const lp=room.localParticipant,L=window.LivekitClient;
 const wanted=new Map([["mic",micTrack],["cam",share?null:camera?.getVideoTracks()[0]],["share",share?.getVideoTracks()[0]]]);
 for(const [key,old] of publicados)if(wanted.get(key)!==old){
   await lp.unpublishTrack(old,false);publicados.delete(key);
 }
 for(const [key,track] of wanted)if(track&&track.readyState==="live"&&!publicados.has(key)){
   const source=key==="mic"?L.Track.Source.Microphone:key==="cam"?L.Track.Source.Camera:L.Track.Source.ScreenShare;
   await lp.publishTrack(track,{source,simulcast:key==="cam",name:key});
   publicados.set(key,track);
 }
}
function layoutTiles(){
 const grid=$("[data-videos]");const entries=[...tiles.entries()].filter(([,t])=>!t.box.hidden);const showing=state?.participantes.find(p=>p.tela&&entries.some(([id])=>id===p.id))?.id;const focus=showing??(share?uid:null)??(entries.some(([id])=>id===pinned)?pinned:null);
 for(const [id,t] of entries){const p=state?.participantes.find(p=>p.id===id);const has=id===uid?!!selectedVideo():!!(t.v.srcObject?.getVideoTracks().some(x=>x.readyState==="live"&&!x.muted)&&(p?(p.camera||p.tela):!!t.v.videoWidth));t.box.classList.toggle("has-video",has);t.box.classList.toggle("is-focus",id===focus);t.box.classList.toggle("is-speaking",id===activeSpeaker);t.m.textContent=(id===uid?!!micTrack:!!p?.microfone)?"Mic ligado":"Mic desligado";t.pin.textContent=pinned===id?"Desafixar":"Fixar";}
 const n=Math.max(1,entries.length),cols=n===1?1:n<=4?2:3;grid.style.setProperty("--meet-cols",cols);grid.style.setProperty("--meet-rows",Math.ceil(n/cols));grid.style.setProperty("--meet-rail",Math.max(1,n-1));grid.classList.toggle("meet-focus",!particular&&focus!==null&&n>1);grid.classList.toggle("meet-single",n===1);grid.classList.toggle("meet-private",particular&&n>1);
}
function paginas(){
 if(!room||!sfu)return;
 const rem=[...room.remoteParticipants.values()].sort((a,b)=>Number(a.identity)-Number(b.identity)),total=rem.length+1,pages=Math.max(1,Math.ceil(total/9));
 page=Math.max(0,Math.min(page,pages-1));
 const visible=new Set([uid,...rem.slice(page===0?0:page*9-1,(page+1)*9-1).map(p=>Number(p.identity))]);
 if(page!==0)visible.delete(uid);
 const presenter=state?.participantes.find(p=>p.tela)?.id;if(presenter!==undefined)visible.add(presenter);if(pinned!==null)visible.add(pinned);
 // Áudio de todos, vídeo de até nove pessoas na página atual.
 for(const [id,t] of tiles)t.box.hidden=!visible.has(id);
 for(const p of rem)for(const pub of p.trackPublications.values()){
   const yes=pub.kind==="audio"||visible.has(Number(p.identity));
   if(pub.isSubscribed!==yes)pub.setSubscribed(yes);
   if(pub.kind==="video"&&yes&&pub.setVideoQuality)pub.setVideoQuality(pub.source===window.LivekitClient.Track.Source.ScreenShare?window.LivekitClient.VideoQuality.HIGH:window.LivekitClient.VideoQuality.LOW);
 }
 $("[data-camera-count]").textContent=total+" / "+(state?.limite||50)+" participantes";
 $("[data-camera-page]").textContent=(page+1)+" / "+pages;
 for(const b of root.querySelectorAll("[data-page]"))b.disabled=Number(b.dataset.page)<0?page===0:page>=pages-1;layoutTiles();
}
function sfuTile(p){
 const id=Number(p.identity),t=tile(id,p.name||p.identity);
 if(!(t.v.srcObject instanceof MediaStream))t.v.srcObject=new MediaStream();
 t.v.onclick=()=>{room?.startAudio().catch(()=>{});t.v.play().catch(()=>{});};
 return t;
}
async function connectSfu(cred){
 const L=window.LivekitClient;if(!L||!cred)throw Error("SDK de mídia ausente. Instale o pacote local.");
 room=new L.Room({adaptiveStream:false,dynacast:true});
 const E=L.RoomEvent;
 room.on(E.ActiveSpeakersChanged,ps=>{activeSpeaker=ps.length?Number(ps[0].identity):null;layoutTiles();});
 room.on(E.ParticipantConnected,p=>{sfuTile(p);paginas();});
 room.on(E.ParticipantDisconnected,p=>{destroyPeer(Number(p.identity));paginas();});
 room.on(E.TrackPublished,(_pub,p)=>{sfuTile(p);paginas();});
 room.on(E.TrackSubscribed,(track,_pub,p)=>{
   const t=sfuTile(p),stream=t.v.srcObject,tr=track.mediaStreamTrack;
   if(!stream.getTracks().some(x=>x.id===tr.id))stream.addTrack(tr);
   t.v.play().catch(()=>status("Clique em um vídeo para liberar o áudio."));paginas();
 });
 room.on(E.TrackUnsubscribed,(track,_pub,p)=>{
   const t=tiles.get(Number(p.identity));if(t?.v.srcObject)t.v.srcObject.removeTrack(track.mediaStreamTrack);layoutTiles();
 });
 room.on(E.Disconnected,()=>{if(joined){status("Conexão de mídia encerrada.");request("sair").catch(()=>{});cleanup();}});
 await room.connect(cred.url,cred.token,{autoSubscribe:false});
 for(const p of room.remoteParticipants.values())sfuTile(p);
 await room.startAudio().catch(()=>{});paginas();
}
for(const b of root.querySelectorAll("[data-page]"))b.onclick=()=>{page+=Number(b.dataset.page);paginas();};
$("[data-unlock-audio]")?.addEventListener("click",()=>{room?.startAudio().catch(()=>{});for(const [id,t] of tiles)if(id!==uid)t.v.play().catch(()=>{});});
function destroyPeer(id){const p=peers.get(id);if(p){p.pc.onicecandidate=null;p.pc.ontrack=null;p.pc.close();peers.delete(id);}tiles.get(id)?.box.remove();tiles.delete(id);if(pinned===id)pinned=null;layoutTiles();}
async function sendSignal(p,sinal){if(joined&&peers.get(p.id)===p)await request("sinal",{para:p.id,instancia:p.instance,sinal});}
async function createPeer(other){
 const pc=new RTCPeerConnection({iceServers:location.protocol==="https:"?[{urls:"stun:stun.l.google.com:19302"}]:[]}),p={pc,id:other.id,instance:other.instancia,ice:[],remote:false,stream:new MediaStream()};
 if(uid<other.id){p.audio=pc.addTransceiver("audio",{direction:"sendrecv"});p.video=pc.addTransceiver("video",{direction:"sendrecv"});}peers.set(other.id,p);
 const t=tile(other.id,other.nome);t.v.srcObject=p.stream;
 pc.ontrack=e=>{if(!p.stream.getTracks().includes(e.track))p.stream.addTrack(e.track);t.v.play().catch(()=>status("Clique no vídeo para liberar o áudio."));t.v.onclick=()=>t.v.play().catch(()=>{});e.track.onmute=layoutTiles;e.track.onunmute=layoutTiles;layoutTiles();};
 pc.onicecandidate=e=>{if(e.candidate)sendSignal(p,{tipo:"ice",candidate:e.candidate.toJSON()}).catch(()=>{});};
 pc.onconnectionstatechange=()=>{t.span.textContent=other.nome+(["failed","disconnected"].includes(pc.connectionState)?" · conexão instável":"");};
 if(uid<other.id){await p.audio.sender.replaceTrack(micTrack?.enabled?micTrack:null);await p.video.sender.replaceTrack(selectedVideo());await pc.setLocalDescription(await pc.createOffer());await sendSignal(p,{tipo:"offer",sdp:pc.localDescription.sdp});}
 return p;
}
async function receive(msg){
 const p=peers.get(msg.de);if(!p||p.instance!==msg.instancia)return;
 const s=msg.sinal;
 if(s.tipo==="ice"){if(p.remote)await p.pc.addIceCandidate(s.candidate);else p.ice.push(s.candidate);return;}
 if((s.tipo==="offer"&&uid<msg.de)||(s.tipo==="answer"&&uid>msg.de))return;
 await p.pc.setRemoteDescription({type:s.tipo,sdp:s.sdp});p.remote=true;
 for(const c of p.ice.splice(0))await p.pc.addIceCandidate(c).catch(()=>{});
 if(s.tipo==="offer"){p.audio=p.pc.getTransceivers().find(t=>t.receiver.track.kind==="audio");p.video=p.pc.getTransceivers().find(t=>t.receiver.track.kind==="video");if(!p.audio||!p.video)throw Error("Oferta de mídia incompleta.");p.audio.direction="sendrecv";p.video.direction="sendrecv";await p.audio.sender.replaceTrack(micTrack?.enabled?micTrack:null);await p.video.sender.replaceTrack(selectedVideo());await p.pc.setLocalDescription(await p.pc.createAnswer());await sendSignal(p,{tipo:"answer",sdp:p.pc.localDescription.sdp});}
}
function renderState(s){
 if(!s.board)s.board=state?.board||[];state=s;const me=s.participantes.find(p=>p.id===uid);
 const people=$("[data-people]");people.replaceChildren();
 for(const p of s.participantes){const row=document.createElement("div"),name=document.createElement("span");name.textContent=(p.mao?"✋ ":"")+p.nome+(p.id===s.host?" · Organizador":"")+(s.rec==="pending"?(p.consent?" · Aceitou":" · Aguardando"):"");row.append(name);if(host&&!particular&&p.id!==uid){const b=document.createElement("button");b.className="btn tiny";b.textContent="Silenciar";b.onclick=()=>act("mutar",{id:p.id});row.append(b);}people.append(row);}
 if($("[data-people-count]"))$("[data-people-count]").textContent="("+s.participantes.length+")";if(particular){const callState=s.chamada+":"+s.participantes.length;if(lastCallState!==callState){lastCallState=callState;status(s.chamada==="aceita"&&s.participantes.length===2?"Chamada em andamento":"Aguardando o outro participante…");}}
 if(me&&me.mute!==mutedSeq){mutedSeq=me.mute;stopMic();syncTracks().catch(()=>{});status("O organizador silenciou seu microfone. Você pode reativá-lo quando desejar.");}
 label("hand",me?.mao?"Baixar mão":"Levantar mão",me?.mao);
 if(s.boardVer!==boardVer){boardVer=s.boardVer;drawBoard();}
 const slide=$("[data-slide]"),a=s.apresentacao;
 if(a){
   if(ultimaPagina!==a.id){const img=slide.ownerDocument.createElement("img");img.alt=a.nome+" · página "+(a.indice+1);img.src="/chat/reunioes/"+root.dataset.meet+"/apresentacao/"+a.id+"/";img.onerror=()=>{if(ultimaPagina===a.id){ultimaPagina=null;}};slide.replaceChildren(img);slide.classList.add("meet-file-page");if(!ultimaPagina&&$("[data-slides-panel]").hidden&&!particular)openPanel("slides");ultimaPagina=a.id;}
   $("[data-present-name]").textContent=a.nome;$("[data-slide-num]").textContent=(a.indice+1)+" / "+a.total;
 }else{
   if(ultimaPagina){ultimaPagina=null;slide.classList.remove("meet-file-page");}
   if(!s.slides.length)delete slide.dataset.opened;slide.textContent=s.slides[s.slide]||"Nenhuma apresentação publicada."; $("[data-present-name]").textContent="";$("[data-slide-num]").textContent=s.slides.length?(s.slide+1)+" / "+s.slides.length:"";
   if(!particular&&s.slides.length&&slide.dataset.opened!=="1"){slide.dataset.opened="1";if($("[data-slides-panel]").hidden)openPanel("slides");}
 }
 if(host&&!particular){if(btn("prev"))btn("prev").disabled=a?(!arquivoApresentado||a.indice===0):s.slide<=0;if(btn("next"))btn("next").disabled=a?(!arquivoApresentado||a.indice+1>=a.total):s.slide+1>=s.slides.length;}
 const rec=$("[data-rec-status]");rec.hidden=s.rec==="off";rec.textContent=s.rec==="on"?"● Gravação em andamento":"Aguardando consentimento";
 $("[data-consent]").hidden=!(s.rec==="pending"&&!me?.consent);if(btn("withdraw"))btn("withdraw").hidden=s.rec!=="on";
 if(host)label("rec",s.rec==="pending"?s.participantes.every(p=>p.consent)?"Iniciar gravação":"Cancelar pedido":s.rec==="on"?"Parar gravação":"Solicitar gravação",s.rec!=="off");
 if(s.rec!=="on"&&recorder?.state==="recording")recorder.stop();layoutTiles();
}
async function apply(s,withSignals=false){
 if(!s||!joined)return;renderState(s);
 if(sfu){paginas();return;}
 if(!withSignals)return;
 const others=s.participantes.filter(p=>p.id!==uid);
 for(const [id,p] of peers)if(!others.some(o=>o.id===id&&o.instancia===p.instance))destroyPeer(id);
 for(const o of others)if(!peers.has(o.id))try{await createPeer(o);}catch(e){destroyPeer(o.id);status("Não foi possível conectar um participante: "+e.message);}
 for(const msg of s.sinais||[])try{await receive(msg);}catch(e){status("Falha na negociação de mídia: "+e.message);}layoutTiles();
}
async function poll(){
 if(!joined||polling||actionBusy)return;polling=true;const e=epoch;
 try{const s=await request("poll",{boardVer});if(joined&&epoch===e){await apply(s,true);failures=0;}}catch(err){if(++failures>=3||[404,409].includes(err.status)){status("Sala encerrada, expirada ou conexão perdida.");cleanup();}else status(err.message);}
 finally{polling=false;}
}
async function act(a,d={}){try{const s=await request(a,d);await apply(s);return true;}catch(e){status(e.message);return false;}}
function stopMic(){mic?.getTracks().forEach(t=>t.stop());mic=null;micTrack?.stop();micTrack=null;inputCtx?.close().catch(()=>{});inputCtx=null;gain=null;label("mic","Ativar microfone",false);}
async function startMic(){
 const s=await navigator.mediaDevices.getUserMedia({audio:{deviceId:$("[data-mic]").value?{exact:$("[data-mic]").value}:undefined,echoCancellation:true,noiseSuppression:true},video:false});
 stopMic();mic=s;inputCtx=new AudioContext();await inputCtx.resume();gain=inputCtx.createGain();gain.gain.value=Number($("[data-gain]").value);const dst=inputCtx.createMediaStreamDestination();inputCtx.createMediaStreamSource(mic).connect(gain).connect(dst);micTrack=dst.stream.getAudioTracks()[0];label("mic","Mutar microfone",true);await syncTracks();await devices();
}
async function startCamera(){const s=await navigator.mediaDevices.getUserMedia({video:{deviceId:$("[data-cam]").value?{exact:$("[data-cam]").value}:undefined,width:{ideal:640},height:{ideal:360}},audio:false});camera?.getTracks().forEach(t=>t.stop());camera=s;label("cam","Desligar câmera",true);await syncTracks();await devices();}
async function stopShare(){share?.getTracks().forEach(t=>t.stop());share=null;label("share","Compartilhar tela",false);await syncTracks();}
async function devices(){
 if(!navigator.mediaDevices?.enumerateDevices)return;
 const list=await navigator.mediaDevices.enumerateDevices();
 for(const [kind,sel] of [["audioinput","[data-mic]"],["videoinput","[data-cam]"],["audiooutput","[data-output]"]]){
  const s=$(sel),val=s.value;s.replaceChildren(new Option("Padrão do sistema",""));
  for(const [i,d] of list.filter(d=>d.kind===kind&&d.deviceId).entries())s.append(new Option(d.label||"Dispositivo "+(i+1),d.deviceId));
  if([...s.options].some(o=>o.value===val))s.value=val;
 }
 $("[data-output]").disabled=typeof HTMLMediaElement.prototype.setSinkId!=="function";
}
function drawBoard(){ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);for(const s of [...(state?.board||[]),...(drawStroke?[drawStroke]:[])]){ctx.strokeStyle=s.cor;ctx.lineWidth=3;ctx.lineCap="round";ctx.lineJoin="round";ctx.beginPath();s.pontos.forEach(([x,y],i)=>{const a=x*canvas.width,b=y*canvas.height;i?ctx.lineTo(a,b):ctx.moveTo(a,b);});ctx.stroke();}}
const pt=e=>{const r=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];};
canvas.onpointerdown=e=>{if(!joined)return;drawStroke={pontos:[pt(e)],cor:$("[data-color]").value};canvas.setPointerCapture(e.pointerId);};
canvas.onpointermove=e=>{if(!drawStroke||drawStroke.pontos.length>=200)return;drawStroke.pontos.push(pt(e));drawBoard();};
canvas.onpointerup=e=>{if(!drawStroke)return;const d=drawStroke;drawStroke=null;if(d.pontos.length>=2)act("desenhar",d);else drawBoard();};canvas.onpointercancel=()=>{drawStroke=null;drawBoard();};
async function recordStart(){
 if(typeof MediaRecorder==="undefined"||!HTMLCanvasElement.prototype.captureStream)throw Error("Gravação não suportada neste navegador.");
 const c=document.createElement("canvas");c.width=1280;c.height=720;const g=c.getContext("2d"),ac=new AudioContext();await ac.resume();const dest=ac.createMediaStreamDestination(),nodes=new Map();
 let frame=0,closed=false,parts=[],bytes=0;
 function tick(){
  if(closed)return;g.fillStyle="#14161c";g.fillRect(0,0,1280,720);const all=[...tiles.entries()].filter(([,t])=>!t.box.hidden),cols=all.length>4?3:all.length>1?2:1,rows=Math.ceil(all.length/cols)||1,w=1280/cols,h=720/rows;
  all.forEach(([id,t],i)=>{const x=i%cols*w,y=Math.floor(i/cols)*h;g.fillStyle="#292d36";g.fillRect(x+4,y+4,w-8,h-8);if(t.v.readyState>=2&&t.v.videoWidth){const scale=Math.min((w-8)/t.v.videoWidth,(h-8)/t.v.videoHeight),vw=t.v.videoWidth*scale,vh=t.v.videoHeight*scale;g.drawImage(t.v,x+(w-vw)/2,y+(h-vh)/2,vw,vh);}g.fillStyle="#ffffff";g.font="20px sans-serif";g.fillText(t.span.textContent,x+12,y+h-16,w-24);});
  const tracks=[micTrack,...(sfu?[...tiles.entries()].filter(([id])=>id!==uid).flatMap(([,t])=>t.v.srcObject?.getAudioTracks()||[]):[...peers.values()].flatMap(p=>p.stream.getAudioTracks()))].filter(t=>t&&t.readyState==="live");
  for(const [id,n] of nodes)if(!tracks.some(t=>t.id===id)){n.disconnect();nodes.delete(id);}
  for(const t of tracks)if(!nodes.has(t.id)){const n=ac.createMediaStreamSource(new MediaStream([t]));n.connect(dest);nodes.set(t.id,n);}
  frame=requestAnimationFrame(tick);
 }
 tick();const stream=c.captureStream(20);stream.addTrack(dest.stream.getAudioTracks()[0]);
 const stop=()=>{if(closed)return;closed=true;cancelAnimationFrame(frame);stream.getTracks().forEach(t=>t.stop());ac.close().catch(()=>{});};recordCleanup=stop;
 try{recorder=new MediaRecorder(stream);}catch(e){stop();throw e;}
 recorder.ondataavailable=e=>{if(e.data.size){parts.push(e.data);bytes+=e.data.size;}if(bytes>150*1024*1024&&recorder?.state==="recording"){recorder.stop();act("rec_parar");status("Limite local de gravação atingido.");}};
 recorder.onstop=()=>{stop();const blob=new Blob(parts,{type:recorder?.mimeType||"video/webm"});const a=document.createElement("a");a.className="btn primary";a.href=URL.createObjectURL(blob);a.download="zen-reuniao-"+Date.now()+(blob.type.includes("mp4")?".mp4":".webm");a.textContent="Baixar gravação ("+Math.round(blob.size/1024)+" KB)";$("[data-download]").append(a);recorder=null;recordCleanup=null;};
 recorder.onerror=()=>{if(recorder?.state==="recording")recorder.stop();else stop();act("rec_parar");status("Falha na gravação.");};
 recorder.start(1000);
}
function cleanup(){restaurarJanela();arquivoApresentado?.dispose?.();arquivoApresentado=null;ultimaPagina=null;joined=false;epoch++;clearInterval(loop);clearInterval(clockTimer);pinned=null;activeSpeaker=null;lastCallState="";const oldRoom=room;room=null;oldRoom?.disconnect().catch(()=>{});publicados.clear();page=0;if(recorder?.state==="recording")recorder.stop();else recordCleanup?.();stopMic();camera?.getTracks().forEach(t=>t.stop());share?.getTracks().forEach(t=>t.stop());camera=null;share=null;for(const id of [...tiles.keys()])if(id!==uid)destroyPeer(id);tiles.get(uid)?.box.remove();tiles.delete(uid);if($("[data-join]"))$("[data-join]").disabled=false;$("[data-live]").hidden=true;$("[data-prejoin]").hidden=false;label("cam","Ativar câmera",false);label("share","Compartilhar tela",false);instance="";}
$("[data-join]").onclick=async()=>{if(busy||joined)return;busy=true;$("[data-join]").disabled=true;try{const s=await request("entrar");instance=s.instancia;joined=true;epoch++;mutedSeq=0;boardVer=-1; $("[data-prejoin]").hidden=true;$("[data-live]").hidden=false;joinedAt=Date.now();clearInterval(clockTimer);clockTimer=setInterval(()=>{const secs=Math.floor((Date.now()-joinedAt)/1000),m=Math.floor(secs/60),s=secs%60;$("[data-clock]").textContent=String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");},1000);localPreview();if(sfu)await connectSfu(s.credenciais);await apply(s,true);loop=setInterval(poll,sfu?1500:1000);status(particular?(s.chamada==="aceita"?"Chamada em andamento":"Chamando… aguardando o outro participante."):"Você está na sala. Ative os dispositivos quando desejar.");await devices().catch(()=>{});}catch(e){status(e.message);if(joined)await request("sair").catch(()=>{});cleanup();}finally{busy=false;}};
if($("[data-copy]"))$("[data-copy]").onclick=async()=>{try{await navigator.clipboard.writeText(location.href);status("Link copiado. Apenas os convidados têm acesso.");}catch{status("Copie o endereço da barra do navegador.");}};
function openPanel(a){
 const key={people:"[data-people-panel]",devices:"[data-device-panel]",board:"[data-board-panel]",slides:"[data-slides-panel]"}[a];const target=key&&$(key),open=!!target&&target.hidden;
 for(const k of ["people","devices","board","slides"]){const sel={people:"[data-people-panel]",devices:"[data-device-panel]",board:"[data-board-panel]",slides:"[data-slides-panel]"}[k];$(sel).hidden=!(k===a&&open);if(btn(k))btn(k).setAttribute("aria-pressed",String(k===a&&open));}
 $("[data-videos]").hidden=open&&(a==="board"||a==="slides");if(a==="board"&&open)drawBoard();
}
root.querySelectorAll("[data-close-panel]").forEach(b=>b.onclick=()=>openPanel(null));
$("[data-decline]")?.addEventListener("click",async()=>{try{await fetch("/chat/reunioes/recusar/",{method:"POST",headers:{"X-CSRF-Token":csrf},body:new URLSearchParams({sala:root.dataset.meet})});}finally{location.assign("/chat/");}});
label("mic","Ativar microfone",false);label("cam","Ativar câmera",false);label("share","Compartilhar tela",false);
function restaurarJanela(){
 if(!pipWindow)return;
 const w=pipWindow;pipWindow=null;
 if(pipAnchor?.isConnected)pipAnchor.replaceWith(root);
 else document.body.append(root);
 pipAnchor=null;root.classList.remove("meet-floating");if(!w.closed)w.close();
}
const floatBtn=$("[data-float]");
if(floatBtn&&window.documentPictureInPicture){
 floatBtn.hidden=false;floatBtn.onclick=async()=>{
  if(pipWindow){restaurarJanela();return;}
  if(!joined){status("Entre na chamada antes de abrir a janela flutuante.");return;}
  try{
   const w=await window.documentPictureInPicture.requestWindow({width:420,height:330});
   pipWindow=w;pipAnchor=document.createComment("zen-meet");root.before(pipAnchor);
   for(const l of document.querySelectorAll('link[rel="stylesheet"]')){
    const link=w.document.createElement("link");link.rel="stylesheet";link.href=l.href;w.document.head.append(link);
   }
   w.document.documentElement.className=document.documentElement.className;
   w.document.body.className=document.body.className;
   root.classList.add("meet-floating");openPanel(null);
   w.document.body.append(root);
   w.addEventListener("pagehide",()=>{if(pipWindow===w)restaurarJanela();},{once:true});
  }catch(e){status("Janela flutuante indisponível: "+e.message);}
 };
}
$("[data-meet-back]")?.addEventListener("click",e=>{
 if(!joined)return;
 e.preventDefault();
 if(window.opener&&!window.opener.closed){window.opener.focus();return;}
 status("Para continuar a reunião, abra o Zen em outra aba ou use Janela flutuante.");
});

function progresso(t){const p=$("[data-present-progress]");if(p)p.textContent=t;}
async function apresentarPagina(doc,indice){
 if(!joined||!doc||indice<0||indice>=doc.total)throw Error("Apresentação indisponível.");
 progresso("Renderizando página "+(indice+1)+"…");const c=await doc.render(indice),jpeg=await window.ZenMeetImport.jpeg(c);
 if(!joined)throw Error("A reunião foi encerrada.");
 const s=await request("apresentar_pagina",{nome:doc.nome,indice,total:doc.total,jpeg});
 await apply(s);progresso("Página "+(indice+1)+" de "+doc.total+" sincronizada.");
}
async function importarArquivo(file){
 if(!host||particular||!joined||apresentacaoOcupada)return;
 apresentacaoOcupada=true;let doc=null,antigo=arquivoApresentado;
 try{progresso("Importando "+file.name+"…");if(!window.ZenMeetImport)throw Error("Importador indisponível.");doc=await window.ZenMeetImport.carregar(file);arquivoApresentado=doc;await apresentarPagina(doc,0);if(antigo&&antigo!==doc)await antigo.dispose?.();const details=$("[data-present-import]");if(details)details.open=false;}
 catch(e){arquivoApresentado=antigo;if(doc&&doc!==antigo)await doc.dispose?.();progresso(e.message||"Não foi possível importar.");status(e.message||"Falha na importação.");}
 finally{apresentacaoOcupada=false;}
}
$("[data-present-file]")?.addEventListener("change",async e=>{const file=e.target.files[0];if(file)await importarArquivo(file);e.target.value="";});
async function importarGoogle(){
 const link=$("[data-present-google]").value.trim();if(!link)throw Error("Cole o link do Google Slides.");
 if(apresentacaoOcupada)return;
 apresentacaoOcupada=true;progresso("Buscando o PDF do Google Slides…");let file;
 try{const r=await fetch("/chat/reunioes/"+root.dataset.meet+"/importar-google/",{method:"POST",credentials:"same-origin",headers:{"X-CSRF-Token":csrf,"X-Requested-With":"fetch"},body:new URLSearchParams({link,instancia:instance})});if(!r.ok){const d=await r.json().catch(()=>({}));throw Error(d.erro||"Não foi possível importar Google Slides.");}file=new File([await r.blob()],"Google Slides.pdf",{type:"application/pdf"});}finally{apresentacaoOcupada=false;}
 await importarArquivo(file);
}

root.addEventListener("click",async e=>{
 const b=e.target.closest("[data-action]");if(!b||!joined||actionBusy)return;
 const a=b.dataset.action;actionBusy=true;
 try{
 if(a==="mic"){if(mic){stopMic();await syncTracks();}else await startMic();}
 else if(a==="cam"){if(camera){camera.getTracks().forEach(t=>t.stop());camera=null;label("cam","Ativar câmera",false);await syncTracks();}else await startCamera();}
 else if(a==="share"){if(share)await stopShare();else{share=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});share.getVideoTracks()[0].onended=()=>stopShare().catch(()=>{});label("share","Parar compartilhamento",true);await syncTracks();}}
 else if(a==="hand")await act("mao",{valor:!state.participantes.find(p=>p.id===uid)?.mao});
 else if(a==="muteAll")await act("mutar",{todos:true});
 else if(a==="board"||a==="slides"||a==="devices"||a==="people"){openPanel(a);if(a==="devices")await devices();}
 else if(a==="clear")await act("limpar_quadro");
 else if(a==="importGoogle")await importarGoogle();
 else if(a==="stopPresentation"){if(!apresentacaoOcupada&&await act("parar_apresentacao")){await arquivoApresentado?.dispose?.();arquivoApresentado=null;ultimaPagina=null;progresso("Apresentação encerrada.");}}
 else if(a==="publish"){if(!apresentacaoOcupada&&await act("slides",{slides:$("[data-slide-text]").value.split(/^\s*---\s*$/m).map(x=>x.trim()).filter(Boolean)})){await arquivoApresentado?.dispose?.();arquivoApresentado=null;}}
 else if(a==="prev"||a==="next"){if(apresentacaoOcupada)return;if(state.apresentacao&&arquivoApresentado){apresentacaoOcupada=true;try{await apresentarPagina(arquivoApresentado,state.apresentacao.indice+(a==="prev"?-1:1));}finally{apresentacaoOcupada=false;}}else{const i=state.slide+(a==="prev"?-1:1);if(i>=0&&i<state.slides.length)await act("slide",{indice:i});}}
 else if(a==="accept"||a==="decline")await act("rec_consentir",{valor:a==="accept"});
 else if(a==="withdraw")await act("rec_parar");
 else if(a==="rec"){
  if(state.rec==="off")await act("rec_pedir");
  else if(state.rec==="pending"&&state.participantes.every(p=>p.consent)){if(await act("rec_iniciar"))try{await recordStart();}catch(e){await act("rec_parar");throw e;}}
  else await act("rec_parar");
 }
 else if(a==="leave"||a==="end"){if(a==="end"&&!confirm("Encerrar a sala para todos?"))return;await request(a==="end"?"encerrar":"sair");cleanup();status("Você saiu da reunião.");if(particular)location.assign("/chat/");}
 }catch(err){status(err.message||"Dispositivo indisponível.");}finally{actionBusy=false;}
});
$("[data-gain]").oninput=e=>{if(gain)gain.gain.value=Number(e.target.value);};
$("[data-volume]").oninput=e=>{for(const [id,t] of tiles)if(id!==uid)t.v.volume=Number(e.target.value);};
$("[data-output]").onchange=async e=>{outputId=e.target.value;try{for(const [id,t] of tiles)if(id!==uid&&t.v.setSinkId)await t.v.setSinkId(outputId);}catch(err){status("Saída de áudio: "+err.message);}};
$("[data-mic]").onchange=()=>{if(mic)startMic().catch(e=>status(e.message));};$("[data-cam]").onchange=()=>{if(camera)startCamera().catch(e=>status(e.message));};
window.addEventListener("pagehide",()=>{if(joined)fetch(url,{method:"POST",credentials:"same-origin",keepalive:true,headers:{"X-CSRF-Token":csrf},body:new URLSearchParams({acao:"sair",instancia:instance,dados:"{}"})}).catch(()=>{});cleanup();});
drawBoard();
})();