(function(){
"use strict";
const root=document.querySelector("[data-meet]");if(!root)return;
const $=s=>root.querySelector(s),uid=Number(document.querySelector('meta[name="usuario-id"]').content),csrf=document.querySelector('meta[name="csrf-token"]').content,host=root.dataset.host==="1",roomBase=(root.dataset.external==="1"?"/meet/sala/":"/chat/reunioes/")+root.dataset.meet+"/",url=roomBase+"acao/";
const core=window.ZenMeetCore,mediaKey="zen:meet:media-preferences";let mediaPrefs=core.preferences();try{mediaPrefs=core.preferences(JSON.parse(localStorage.getItem(mediaKey)||"{}")||{});}catch{}const individualVolume=new Map();
const sfu=root.dataset.sfu==="1",particular=root.dataset.private==="1";let layoutMode="speaker",peopleSignature="",pinned=null,activeSpeaker=null,joinedAt=0,clockTimer=0,lastCallState="";let room=null,page=0,publicados=new Map(),filaMidia=Promise.resolve();
let pipWindow=null,pipAnchor=null;let instance="",state=null,joined=false,busy=false,loop=0,polling=false,failures=0,actionBusy=false,epoch=0;
let videoPresentation=null,videoStarting=false;let mic=null,camera=null,share=null,inputCtx=null,gain=null,micTrack=null,outputId="",mutedSeq=0,micAnalyser=null,preBusy=false,meterTimer=0,deviceEpoch=0,outputTestBusy=false;
let recorder=null,recordCleanup=null,drawStroke=null,boardVer=-1;let arquivoApresentado=null,apresentacaoOcupada=false,ultimaPagina=null;const bibliotecaLocal=[],notasPrivadas=new Map();let previewGeneration=0,notesKey="",browseSignature="",permissionSignature="";let presenterStarted=0,presenterPageStarted=0,presenterKey="",presenterPageKey="";
let screenTrack=null,screenCapture=null,screenOverlay=null,screenGesture=null,screenTool="pan",screenBusy=false,screenRenderVersion=-1,screenResize=null;
const peers=new Map(),tiles=new Map(),canvas=$("[data-board]"),ctx=canvas.getContext("2d");
const status=(t,kind="info")=>{const el=$("[data-status]");el.dataset.kind=kind;if(el.textContent!==t)el.textContent=t;el.hidden=!t;};
const btn=a=>$('[data-action="'+a+'"]');
function label(a,t,on){const b=btn(a);if(b){const text=b.querySelector("[data-label]");if(text)text.textContent=t;else b.textContent=t;b.title=t;b.setAttribute("aria-label",t);b.setAttribute("aria-pressed",String(!!on));}}
async function request(acao,dados={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),acao==="poll"?7000:15000);
 try{const r=await fetch(url,{method:"POST",credentials:"same-origin",cache:"no-store",signal:controller.signal,headers:{"X-CSRF-Token":csrf,"X-Requested-With":"fetch"},body:new URLSearchParams({acao,dados:JSON.stringify(dados),instancia:instance})});
 if(r.status===204)return null;const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(d.erro||"Falha de comunicação."),{status:r.status});return d;}catch(e){if(e.name==="AbortError")throw Error("Tempo de resposta excedido.");throw e;}finally{clearTimeout(timer);}
}
function filaMao(s=state){return core.handQueue(s?.participantes||[]);}
function ownHandPosition(queue){
 const position=core.handPosition(queue,uid),el=$("[data-own-hand-position]");
 if(!el)return;
 el.hidden=!position;el.textContent=position?String(position):"";
 label("hand",position?"Baixar mão · posição "+position+" na fila":"Levantar mão",!!position);
}
function handMark(el,n,total=false){
 if(!el)return;el.hidden=!n;if(!n)return;
 const title=total?n+" mãos levantadas":"Posição "+n+" na fila de fala";
 if(el.dataset.number===String(n))return;el.dataset.number=String(n);el.setAttribute("aria-label",title);el.title=title;
 const doc=el.ownerDocument,ns="http://www.w3.org/2000/svg",svg=doc.createElementNS(ns,"svg"),p=doc.createElementNS(ns,"path"),badge=doc.createElement("sup");
 svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.7");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");
 p.setAttribute("d","M7 11V6a1.5 1.5 0 0 1 3 0v4-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-7 7c-3 0-5-2-6-4l-3-5a1.6 1.6 0 0 1 3-2l1 2");svg.append(p);badge.className="meet-hand-number";badge.setAttribute("aria-hidden","true");badge.textContent=String(n);el.replaceChildren(svg,badge);
}
function tile(id,nome){
 if(tiles.has(id))return tiles.get(id);
 const box=document.createElement("div"),v=document.createElement("video"),span=document.createElement("span");
 box.className="zen-meet-tile";v.autoplay=true;v.playsInline=true;v.muted=id===uid;v.volume=core.participantVolume(Number($("[data-volume]").value),individualVolume.get(id));
 span.textContent=nome;const avatar=document.createElement("div");avatar.className="meet-avatar";avatar.textContent=(nome.trim().split(/\s+/).map(n=>n[0]).slice(0,2).join("")||"?").toUpperCase();const m=document.createElement("div");m.className="meet-tile-mic";m.textContent="Mic desligado";const pin=document.createElement("button");pin.type="button";pin.className="meet-pin";pin.textContent="Fixar";pin.setAttribute("aria-label","Fixar "+nome);pin.onclick=()=>{pinned=pinned===id?null:id;if(sfu)paginas();else layoutTiles();};box.classList.toggle("is-local",id===uid);const hand=document.createElement("div");hand.className="meet-hand-mark";hand.setAttribute("role","img");hand.hidden=true;const baton=document.createElement("div");baton.className="meet-baton-mark";baton.textContent="Com a palavra";baton.hidden=true;const nameplate=document.createElement("div");nameplate.className="meet-tile-nameplate";nameplate.append(span,hand);box.append(avatar,v,nameplate,m,baton);if(!particular)box.append(pin);$("[data-videos]").append(box);tiles.set(id,{box,v,span,m,pin,hand,baton});v.onloadedmetadata=()=>layoutTiles();v.onplaying=()=>layoutTiles();layoutTiles();
 if(id!==uid&&outputId&&v.setSinkId)v.setSinkId(outputId).catch(()=>{});
 return tiles.get(id);
}
function selectedAudio(){
 const v=videoPresentation;if(!v?.dest)return micTrack?.enabled?micTrack:null;
 if(v.mic!==micTrack){v.micSource?.disconnect();v.micSource=null;v.mic=micTrack;if(micTrack?.readyState==="live"){v.micSource=v.ctx.createMediaStreamSource(new MediaStream([micTrack]));v.micSource.connect(v.dest);}}
 return v.dest.stream.getAudioTracks()[0];
}
function selectedVideo(){return share?.getVideoTracks()[0]||camera?.getVideoTracks()[0]||null;}
function localPreview(){const t=tile(uid,"Você");const track=selectedVideo();t.v.srcObject=new MediaStream(track?[track]:[]);t.v.play().catch(()=>{});layoutTiles();}
async function syncTracks(){if(sfu){localPreview();const run=filaMidia.catch(()=>{}).then(syncSfu);filaMidia=run;await run;}else{const audio=selectedAudio(),video=selectedVideo();await Promise.allSettled([...peers.values()].flatMap(p=>[p.audio?.sender.replaceTrack(audio),p.video?.sender.replaceTrack(video)].filter(Boolean)));localPreview();}const capture=share?.getVideoTracks()[0]||null;if(capture!==screenTrack){screenTrack=capture;screenCapture=capture?crypto.randomUUID():null;}
 if(joined)await request("midia",{camera:!!camera,microfone:!!selectedAudio(),tela:!!share,telaAnotavel:!!capture&&!videoPresentation,telaCaptura:screenCapture}).catch(()=>{});layoutTiles();}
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
 const grid=$("[data-videos]");const entries=[...tiles.entries()].filter(([,t])=>!t.box.hidden);const showing=state?.participantes.find(p=>p.tela&&entries.some(([id])=>id===p.id))?.id;const designated=state?.orador??null;const focus=showing??(share?uid:null)??(entries.some(([id])=>id===pinned)?pinned:null)??(layoutMode==="speaker"&&entries.some(([id])=>id===designated)?designated:null)??(layoutMode==="speaker"&&entries.some(([id])=>id===activeSpeaker)?activeSpeaker:null);
 const byId=new Map((state?.participantes||[]).map(p=>[p.id,p])),queue=filaMao();
 const caption=$("[data-stage-caption]");if(caption)caption.textContent=showing!=null?"Compartilhamento de tela":pinned!=null?"Participante fixado":layoutMode==="speaker"&&designated!==null?"Orador designado":layoutMode==="speaker"&&activeSpeaker!==null?"Orador ativo":"Galeria";
 for(const [id,t] of entries){const p=byId.get(id);const has=id===uid?!!selectedVideo():!!(t.v.srcObject?.getVideoTracks().some(x=>x.readyState==="live"&&!x.muted)&&(p?(p.camera||p.tela):!!t.v.videoWidth));t.box.classList.toggle("has-video",has);t.box.classList.toggle("is-focus",id===focus);t.box.classList.toggle("is-speaking",id===activeSpeaker);t.box.classList.toggle("has-hand",!!p?.mao);t.box.classList.toggle("has-baton",id===designated);handMark(t.hand,core.handPosition(queue,id));t.baton.hidden=id!==designated;t.m.textContent=(id===uid?!!micTrack:!!p?.microfone)?"Mic ligado":"Mic desligado";t.pin.textContent=pinned===id?"Desafixar":"Fixar";}
 const n=Math.max(1,entries.length);grid.dataset.count=String(n);entries.forEach(([,t],i)=>{t.box.classList.toggle("meet-last-visible",i===entries.length-1);t.box.classList.toggle("meet-penultimate-visible",i===entries.length-2);});const cols=n===1?1:n<=4?2:3;grid.style.setProperty("--meet-cols",cols);grid.style.setProperty("--meet-rows",Math.ceil(n/cols));grid.style.setProperty("--meet-rail",Math.max(1,n-1));grid.classList.toggle("meet-focus",!particular&&focus!==null&&n>1);grid.classList.toggle("meet-single",n===1);grid.classList.toggle("meet-private",particular&&n>1);
 renderScreenMarks();
}
for(const b of root.querySelectorAll("[data-layout]"))b.addEventListener("click",()=>{layoutMode=b.dataset.layout==="speaker"?"speaker":"gallery";pinned=null;for(const x of root.querySelectorAll("[data-layout]"))x.setAttribute("aria-pressed",String(x.dataset.layout===layoutMode));if(sfu)paginas();else layoutTiles();});
const requestedSfuQuality=new WeakMap();
function paginas(){
 if(!room||!sfu)return;
 const rem=[...room.remoteParticipants.values()].sort((a,b)=>Number(a.identity)-Number(b.identity)),total=rem.length+1,pages=Math.max(1,Math.ceil(total/9));
 page=Math.max(0,Math.min(page,pages-1));
 const visible=new Set([uid,...rem.slice(page===0?0:page*9-1,(page+1)*9-1).map(p=>Number(p.identity))]);
 if(page!==0)visible.delete(uid);
 const presenter=state?.participantes.find(p=>p.tela)?.id;if(presenter!==undefined)visible.add(presenter);if(pinned!==null)visible.add(pinned);if(layoutMode==="speaker"&&state?.orador!=null)visible.add(state.orador);else if(layoutMode==="speaker"&&activeSpeaker!=null)visible.add(activeSpeaker);
 // Áudio de todos, vídeo de até nove pessoas na página atual.
 for(const [id,t] of tiles)t.box.hidden=!visible.has(id);
 for(const p of rem)for(const pub of p.trackPublications.values()){
   const yes=pub.kind==="audio"||visible.has(Number(p.identity));
   if(pub.isSubscribed!==yes)pub.setSubscribed(yes);
   if(pub.kind==="video"&&yes&&pub.setVideoQuality){
    const id=Number(p.identity),focused=presenter??pinned??(layoutMode==="speaker"?(state?.orador??activeSpeaker):null);
    const L=window.LivekitClient,q=pub.source===L.Track.Source.ScreenShare||id===focused?L.VideoQuality.HIGH:L.VideoQuality.LOW;
    if(requestedSfuQuality.get(pub)!==q){pub.setVideoQuality(q);requestedSfuQuality.set(pub,q);}
   }else if(!yes)requestedSfuQuality.delete(pub);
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
 room.on(E.ActiveSpeakersChanged,ps=>{activeSpeaker=ps.length?Number(ps[0].identity):null;paginas();});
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
 pc.onconnectionstatechange=()=>{const connected=pc.connectionState==="connected";if(connected){p.retries=0;p.disconnectedAt=0;p.lastRestart=0;}else if(["failed","disconnected"].includes(pc.connectionState))p.disconnectedAt||=Date.now();t.box.classList.toggle("meet-core-unstable",!connected&&["failed","disconnected"].includes(pc.connectionState));t.span.title=other.nome+(t.box.classList.contains("meet-core-unstable")?" · conexão instável":"");};
 if(uid<other.id){await p.audio.sender.replaceTrack(selectedAudio());await p.video.sender.replaceTrack(selectedVideo());await pc.setLocalDescription(await pc.createOffer());await sendSignal(p,{tipo:"offer",sdp:pc.localDescription.sdp});}
 return p;
}
async function restartPeer(p,manual=false){
 if(!joined||!p||peers.get(p.id)!==p||p.restarting||Date.now()-(p.lastRestart||0)<10000)return;
 if(p.pc.signalingState!=="stable")return;
 if(!manual&&(p.retries||0)>=3)return;
 p.lastRestart=Date.now();p.retries=(p.retries||0)+1;p.restarting=true;
 try{
   if(uid>p.id){await sendSignal(p,{tipo:"restart"});return;}
   await p.pc.setLocalDescription(await p.pc.createOffer({iceRestart:true}));
   await sendSignal(p,{tipo:"offer",sdp:p.pc.localDescription.sdp});
 }catch{status("Não foi possível reconectar a mídia. Tente sair e entrar novamente.");}
 finally{p.restarting=false;}
}
let adaptive=core.adaptiveState(mediaPrefs.quality),cameraAdjustment=Promise.resolve(),adaptiveError="",pollLatency=null;
let networkTimer=0,networkBusy=false,speakerHistory=null;
function metric(n,unit){return Number.isFinite(n)?Math.round(n*10)/10+unit:"—";}
function renderNetwork(summary,details,quality){
 const bar=$("[data-network]");if(!bar)return;bar.dataset.quality=quality;$("[data-network-summary]").textContent=summary;const alert=$("[data-network-alert]");if(alert){alert.hidden=quality!=="poor"&&quality!=="offline";alert.textContent=quality==="offline"?"Mídia desconectada":"Conexão instável";alert.setAttribute("aria-label",alert.textContent+". Abrir configurações.");}
 const list=$("[data-core-network-detail]");if(!list)return;
 const signature=JSON.stringify(details);if(list.dataset.signature===signature)return;list.dataset.signature=signature;
 list.replaceChildren();const doc=list.ownerDocument;
 for(const [name,value] of details){const row=doc.createElement("div"),label=doc.createElement("span"),data=doc.createElement("strong");label.textContent=name;data.textContent=value;row.append(label,data);list.append(row);}
}
const qualityLabels={economy:"Econômica",balanced:"Equilibrada",high:"Alta",fullhd:"Full HD"};
function adaptiveLabel(){
 const track=camera?.getVideoTracks()[0],settings=track?.getSettings(),quality=qualityLabels[adaptive.quality]||adaptive.quality;
 for(const el of root.querySelectorAll("[data-core-adaptive-status]"))el.textContent=sfu?"SFU: controle de camadas de recepção":!track?"Câmera desligada":!mediaPrefs.adaptive?"Modo fixo":share?"Adaptação pausada durante compartilhamento":adaptiveError||("Perfil efetivo: "+quality+" · "+(settings?.height?settings.height+"p":"resolução em medição"));
}
async function adjustAdaptive(grade){
 if(!joined||sfu||share||settingsBusy||!mediaPrefs.adaptive){adaptive={...adaptive,badSince:null,goodSince:null,last:null};return;}
 const track=camera?.getVideoTracks()[0];if(!track||track.readyState!=="live")return;
 const previous=adaptive,next=core.adaptiveStep(previous,mediaPrefs.quality,grade,Date.now());
 if(previous.quality===next.quality){adaptive=next;return;}
 const e=epoch;
 cameraAdjustment=(async()=>{try{
  await track.applyConstraints(core.cameraConstraints(next.quality,mediaPrefs.quality));
  if(joined&&epoch===e&&camera?.getVideoTracks()[0]===track){adaptive=next;adaptiveError="";}
 }catch{if(joined&&epoch===e&&camera?.getVideoTracks()[0]===track){adaptive={...previous,badSince:null,goodSince:null,changed:Date.now()};adaptiveError="Ajuste automático indisponível no dispositivo.";}}})();
 await cameraAdjustment;
}
async function networkStats(){
 if(!joined||sfu||networkBusy)return;networkBusy=true;const e=epoch;
 try{
  const ps=[...peers.values()],rtts=[],losses=[],jitters=[],levels=[],details=[],outgoing=[];
  for(const p of ps){
   if(p.pc.connectionState==="failed"||p.pc.connectionState==="disconnected"&&Date.now()-(p.disconnectedAt||Date.now())>=5000)restartPeer(p).catch(()=>{});
   try{
    const stats=await p.pc.getStats(),inbound=[],reports=[];let rtt=null,jitter=null,loss=null;
    stats.forEach(x=>{
     if(x.type==="outbound-rtp"||x.type==="remote-inbound-rtp")reports.push(x);
     if(x.type==="candidate-pair"&&x.state==="succeeded"&&x.nominated&&Number.isFinite(x.currentRoundTripTime))rtt=x.currentRoundTripTime*1000;
     if(x.type==="inbound-rtp"){
      if(Number.isFinite(x.packetsReceived)&&Number.isFinite(x.packetsLost))inbound.push(x);
      if((x.kind==="audio"||x.mediaType==="audio")){if(Number.isFinite(x.audioLevel)&&state?.participantes.find(o=>o.id===p.id)?.microfone)levels.push({id:p.id,level:x.audioLevel});if(Number.isFinite(x.jitter))jitter=Math.max(jitter??0,x.jitter*1000);}
     }
    });
    const delta=core.countersDelta(p.lastCounters,inbound);p.lastCounters=delta.counters;loss=delta.loss;
    const sent=core.outgoingVideo(p.videoCounters,reports);p.videoCounters=sent.counters;if(p.pc.connectionState==="connected"&&p.video?.sender.track===camera?.getVideoTracks()[0]&&camera&&!share)outgoing.push(sent);
    if(Number.isFinite(rtt))rtts.push(rtt);if(Number.isFinite(jitter))jitters.push(jitter);if(Number.isFinite(loss))losses.push(loss);
    const name=state?.participantes.find(o=>o.id===p.id)?.nome||"Participante";
    details.push([name,(p.pc.connectionState==="connected"?"Conectado":"Em conexão")+" · RTT "+metric(rtt," ms")+" · perda "+metric(loss,"%")+" · jitter "+metric(jitter," ms")]);
   }catch{}
  }
  if(!joined||epoch!==e)return;
  const ok=ps.filter(p=>p.pc.connectionState==="connected").length;
  const grade=outgoing.some(v=>v.grade==="poor")?"poor":outgoing.length&&outgoing.length===ok&&ok===ps.length&&outgoing.every(v=>v.grade==="good")?"good":"unknown";
  await adjustAdaptive(grade);if(!joined||epoch!==e)return;adaptiveLabel();
  const rates=outgoing.filter(v=>Number.isFinite(v.bps)),send=rates.length?rates.reduce((sum,v)=>sum+v.bps,0)/1000000:null;
  const sentLoss=outgoing.map(v=>v.loss).filter(Number.isFinite),sentRtt=outgoing.map(v=>v.rtt).filter(Number.isFinite),sentFps=outgoing.map(v=>v.fps).filter(Number.isFinite);
  details.push(["Envio de câmera (agregado)",metric(send," Mbit/s")],["Perda remota de vídeo (máx.)",metric(sentLoss.length?Math.max(...sentLoss):null,"%")],["RTT de vídeo enviado (máx.)",metric(sentRtt.length?Math.max(...sentRtt):null," ms")],["FPS de envio (mín.)",metric(sentFps.length?Math.min(...sentFps):null," fps")],["Limitação de codificador",outgoing.some(v=>v.limitedCpu)?"CPU":outgoing.some(v=>v.limitedBandwidth)?"Banda":outgoing.some(v=>v.grade==="good")?"Sem limitação reportada":"Sem dados suficientes"],["Latência HTTP da sala",metric(pollLatency," ms")],["Adaptação P2P",mediaPrefs.adaptive?(share?"Pausada":adaptiveError||qualityLabels[adaptive.quality]):"Desativada"]);
  if(micAnalyser&&micTrack?.enabled){const wave=new Float32Array(micAnalyser.fftSize);micAnalyser.getFloatTimeDomainData(wave);levels.push({id:uid,level:Math.sqrt(wave.reduce((s,x)=>s+x*x,0)/wave.length)});}
  speakerHistory=core.speaker(speakerHistory,levels,Date.now());activeSpeaker=speakerHistory?.id??null;layoutTiles();
  const max=xs=>xs.length?Math.max(...xs):null,rtt=max(rtts),loss=max(losses),jitter=max(jitters),q=core.classify({total:ps.length,connected:ok,rtt,loss,jitter});
  const labels={idle:"Aguardando participantes",offline:"Sem mídia conectada",poor:"Conexão instável",fair:"Conexão regular",good:"Conexão boa",unknown:"Conectado · medindo"};
  const cam=camera?.getVideoTracks()[0]?.getSettings();if(cam?.width&&cam?.height)details.unshift(["Câmera local",cam.width+"×"+cam.height+(cam.frameRate?" · "+Math.round(cam.frameRate)+" fps":"")]);
  details.unshift(["Transporte","P2P · diagnóstico local"],["RTT máximo",metric(rtt," ms")],["Perda recente máxima",metric(loss,"%")],["Jitter de áudio máximo",metric(jitter," ms")]);
  renderNetwork(labels[q]+(ps.length?" · "+ok+"/"+ps.length+" conexões":""),details,q);
 }finally{networkBusy=false;}
}
$("[data-network-alert]")?.addEventListener("click",()=>{if($("[data-device-panel]").hidden)openPanel("devices");else $("[data-retry-ice]")?.focus();});
$("[data-retry-ice]")?.addEventListener("click",()=>{for(const p of peers.values())if(p.pc.connectionState!=="connected")restartPeer(p,true).catch(()=>{});networkStats().catch(()=>{});});
async function receive(msg){
 const p=peers.get(msg.de);if(!p||p.instance!==msg.instancia)return;
 const s=msg.sinal;
 if(s.tipo==="restart"){if(uid<msg.de)await restartPeer(p,true);return;}
 if(s.tipo==="ice"){if(p.remote)await p.pc.addIceCandidate(s.candidate);else if(p.ice.length<128)p.ice.push(s.candidate);return;}
 if((s.tipo==="offer"&&uid<msg.de)||(s.tipo==="answer"&&uid>msg.de))return;
 await p.pc.setRemoteDescription({type:s.tipo,sdp:s.sdp});p.remote=true;
 for(const c of p.ice.splice(0))await p.pc.addIceCandidate(c).catch(()=>{});
 if(s.tipo==="offer"){p.audio=p.pc.getTransceivers().find(t=>t.receiver.track.kind==="audio");p.video=p.pc.getTransceivers().find(t=>t.receiver.track.kind==="video");if(!p.audio||!p.video)throw Error("Oferta de mídia incompleta.");p.audio.direction="sendrecv";p.video.direction="sendrecv";await p.audio.sender.replaceTrack(selectedAudio());await p.video.sender.replaceTrack(selectedVideo());await p.pc.setLocalDescription(await p.pc.createAnswer());await sendSignal(p,{tipo:"answer",sdp:p.pc.localDescription.sdp});}
}
let docMode="auto",docZoom=1,docIdentity=null,railHidden=false,focusPresentation=false,chatVisible=false,lastChat="",lastSeenChat="";
let boardFocus=false,boardShareSeen=-1,boardAutoOpened=false,boardShareBusy=false,boardPreviousPanel=null;
const annotations=window.ZenMeetAnnotations(root,{host,send:(a,d)=>act(a,d),status});
function presentationLayout(){
 const open=!$("[data-slides-panel]").hidden,active=!!(state?.apresentacao||state?.slides?.length)&&open&&!particular,boardOpen=!$("[data-board-panel]").hidden&&!particular;
 root.classList.toggle("meet-board-open",boardOpen);root.classList.toggle("meet-board-focus",boardOpen&&boardFocus);
 for(const b of root.querySelectorAll("[data-board-view]"))b.setAttribute("aria-pressed",String((b.dataset.boardView==="focus")===boardFocus));
 root.classList.toggle("meet-presenting",active);
 root.classList.toggle("meet-studio-open",open&&!particular);
 const empty=$("[data-studio-empty]");if(empty){empty.hidden=active;$("[data-slide]").hidden=!active;const nav=$(".studio-page-nav");if(nav)nav.hidden=!active;}
 root.classList.toggle("meet-present-focus",active&&focusPresentation);
 root.classList.toggle("meet-rail-hidden",active&&railHidden);
 $("[data-rail-head]").hidden=!active&&(!boardOpen||boardFocus);
 $("[data-rail-toggle]").hidden=!active;$("[data-rail-toggle]").setAttribute("aria-pressed",String(!railHidden&&!focusPresentation));
 $("[data-presentation-focus]").hidden=!active;$("[data-presentation-focus]").setAttribute("aria-pressed",String(focusPresentation));const focusLabel=$("[data-presentation-focus] span");if(focusLabel)focusLabel.textContent=focusPresentation?"Restaurar":"Foco";$("[data-presentation-focus]").setAttribute("aria-label",focusPresentation?"Restaurar palco":"Modo foco");
 const importToggle=$("[data-import-toggle]");if(importToggle)importToggle.hidden=false;if(!open){let closed=false;for(const sel of ["[data-studio-import]","[data-present-library]","[data-present-notes]"]){const p=$(sel);if(p&&!p.hidden){p.hidden=true;closed=true;}}if(closed)previewGeneration++;}syncPresenterPanels();
 const railAvailable=joined&&!particular&&!(active&&focusPresentation)&&!(boardOpen&&boardFocus)&&$("[data-people-panel]").hidden&&$("[data-device-panel]").hidden&&!root.classList.contains("meet-floating");
 $("[data-room-chat-open]").hidden=!railAvailable||chatVisible;
 $("[data-room-chat]").hidden=!railAvailable||!chatVisible;
 root.classList.toggle("meet-chat-expanded",railAvailable&&chatVisible);
 const sideOpen=!$("[data-people-panel]").hidden||!$("[data-device-panel]").hidden;root.classList.toggle("meet-side-expanded",joined&&sideOpen);
 for(const [action,selector] of [["people","[data-people-panel]"],["devices","[data-device-panel]"]]){const opened=joined&&!$(selector).hidden;btn(action)?.setAttribute("aria-expanded",String(opened));}
 $("[data-room-chat-open]").setAttribute("aria-expanded",String(railAvailable&&chatVisible));
 if(btn("chat")){const opened=railAvailable&&chatVisible;btn("chat").setAttribute("aria-pressed",String(opened));btn("chat").setAttribute("aria-expanded",String(opened));btn("chat").setAttribute("aria-label",opened?"Recolher chat":"Abrir chat");}
 if($("[data-stage-toolbar]"))$("[data-stage-toolbar]").hidden=particular||active||open||!$("[data-board-panel]").hidden;
 $("[data-video-rail]").hidden=boardOpen?boardFocus:(open&&!active)||(active&&(railHidden||focusPresentation));
 const pages=$(".meet-pages");if(pages&&pages.parentElement!==$("[data-video-rail]"))$("[data-video-rail]").append(pages);
 scheduleFit();
}
function toggleRail(){if(!$("[data-board-panel]").hidden){boardFocus=true;presentationLayout();return;}railHidden=!(railHidden||focusPresentation);focusPresentation=false;presentationLayout();}
$("[data-rail-toggle]").onclick=toggleRail;$("[data-rail-collapse]").onclick=toggleRail;
$("[data-presentation-focus]").onclick=()=>{focusPresentation=!focusPresentation;presentationLayout();};
for(const b of root.querySelectorAll("[data-board-view]"))b.onclick=()=>{boardFocus=b.dataset.boardView==="focus";presentationLayout();requestAnimationFrame(resizeBoard);};
function syncBoardSharing(s){
 const share=s.boardShare||{uid:null,versao:0},button=$("[data-board-share]"),indicator=$("[data-board-share-indicator]"),info=$("[data-board-share-status]");if(!button||particular||root.dataset.external==="1")return;
 if(share.versao<boardShareSeen)return;const active=share.uid!==null,canStop=active&&(share.uid===uid||host),person=s.participantes.find(p=>p.id===share.uid);button.disabled=boardShareBusy||(active&&!canStop);button.setAttribute("aria-pressed",String(active));const label=canStop?"Parar compartilhamento":active?"Quadro compartilhado":"Compartilhar quadro";$("[data-board-share-label]").textContent=label;button.title=label;button.setAttribute("aria-label",label);info.hidden=!active;const msg=active?(share.uid===uid?"Você está compartilhando":(person?.nome||"Participante")+" está compartilhando"):"";if(info.textContent!==msg)info.textContent=msg;if(indicator)indicator.hidden=!active;
 if(share.versao<=boardShareSeen)return;boardShareSeen=share.versao;
 if(active&&share.uid!==uid){const panel=$("[data-board-panel]");if(panel.hidden){boardPreviousPanel=$("[data-slides-panel]").hidden?null:"slides";boardAutoOpened=true;openPanel("board",{focus:false});}}
 else if(!active&&boardAutoOpened){boardAutoOpened=false;if(!$("[data-board-panel]").hidden)openPanel(boardPreviousPanel,{focus:false});boardPreviousPanel=null;}
}
$("[data-board-share]")?.addEventListener("click",async()=>{if(!joined||boardShareBusy)return;const active=state?.boardShare?.uid!=null;if(active&&state.boardShare.uid!==uid&&!host)return;const session=epoch;boardShareBusy=true;const button=$("[data-board-share]");button.disabled=true;try{await act(active?"quadro_parar_compartilhamento":"quadro_compartilhar");}finally{if(epoch===session){boardShareBusy=false;if(joined&&state)syncBoardSharing(state);}}});
$("[data-board-share-indicator]")?.addEventListener("click",()=>{if(joined&&$("[data-board-panel]").hidden)openPanel("board");});
const presenterPanels={import:"[data-studio-import]",library:"[data-present-library]",notes:"[data-present-notes]"};
function syncPresenterPanels(){for(const [k,sel] of Object.entries(presenterPanels)){const panel=$(sel),open=!!panel&&!panel.hidden;const trigger=k==="import"?$("[data-import-toggle]"):k==="library"?$("[data-present-library-toggle][aria-controls]"):$("[data-present-notes-toggle]");trigger?.setAttribute("aria-expanded",String(open));if(k==="library")trigger?.setAttribute("aria-pressed",String(open));}}
function setPresenterPanel(which,{focus=false}={}){for(const [key,sel] of Object.entries(presenterPanels)){const panel=$(sel);if(panel)panel.hidden=key!==which;}previewGeneration++;syncPresenterPanels();scheduleFit();if(focus&&which){const panel=$(presenterPanels[which]);panel?.querySelector("header button")?.focus();}}
function presenterReturnFocus(which){const trigger=which==="import"?$("[data-import-toggle]"):which==="library"?$("[data-present-library-toggle][aria-controls]"):$(".studio-options>summary");trigger?.focus();}
function fecharImportacao(focus=false){const panel=$("[data-studio-import]");if(panel&&!panel.hidden){const hadFocus=panel.contains(root.ownerDocument.activeElement);panel.hidden=true;syncPresenterPanels();scheduleFit();if(focus===true||hadFocus)presenterReturnFocus("import");}}
function abrirImportacao(){const panel=$("[data-studio-import]");if(!panel)return;setPresenterPanel("import",{focus:true});const d=$("[data-present-import]");d.hidden=false;d.open=true;$("[data-text-import]").hidden=false;}
$("[data-import-toggle]")?.addEventListener("click",()=>{if($("[data-studio-import]").hidden)abrirImportacao();else fecharImportacao(true);});
$("[data-studio-add]")?.addEventListener("click",abrirImportacao);
$("[data-studio-import-close]")?.addEventListener("click",()=>fecharImportacao(true));
$("[data-studio-annotation-close]")?.addEventListener("click",()=>{const d=$(".presenter-annotation-disclosure");d.open=false;d.querySelector("summary")?.focus();});
root.addEventListener("keydown",e=>{if(e.key==="Escape"){if(boardLibrary?.open)return;const side=[ $("[data-people-panel]"),$("[data-device-panel]") ].find(p=>!p.hidden);if(side){closeSidePanel(side);e.preventDefault();return;}const menu=e.target.closest?.(".meet-more-menu[open]");if(menu){menu.open=false;menu.querySelector("summary")?.focus();e.preventDefault();return;}const tools=$(".presenter-annotation-disclosure");if(tools?.open){tools.open=false;tools.querySelector("summary")?.focus();e.preventDefault();return;}if(!$("[data-board-panel]").hidden&&boardInspectorOpen){closeBoardInspector(true);e.preventDefault();return;}const presenterOpen=Object.entries(presenterPanels).find(([k,sel])=>$(sel)&&!$(sel).hidden&&!$("[data-slides-panel]").hidden);if(presenterOpen){setPresenterPanel(null);presenterReturnFocus(presenterOpen[0]);e.preventDefault();return;}if(chatVisible&&!$("[data-room-chat]").hidden){setChatOpen(false,true);e.preventDefault();return;}fecharImportacao();$('[data-anot-tool="pan"]')?.click();for(const d of root.querySelectorAll(".studio-options,.presenter-annotation-disclosure"))d.open=false;for(const p of ["[data-present-library]","[data-present-notes]"]){const panel=$(p);if(panel)panel.hidden=true;}}});
function setChatOpen(open,focus=false){
 chatVisible=!!open&&!particular;
 if(chatVisible){focusPresentation=false;boardFocus=false;
  for(const [p,selector] of [["people","[data-people-panel]"],["devices","[data-device-panel]"]]){$(selector).hidden=true;if(btn(p))btn(p).setAttribute("aria-pressed","false");}
  lastSeenChat=lastChat;
 }
 presentationLayout();
 if(state)renderRoomChat(state);
 if(chatVisible&&!$("[data-room-chat]").hidden){const list=$("[data-room-chat-messages]");list.scrollTop=list.scrollHeight;if(focus)$("[data-room-chat-close]").focus();}
 else if(focus)btn("chat")?.focus();
}
$("[data-room-chat-open]").onclick=()=>setChatOpen(true,true);
$("[data-room-chat-close]").onclick=()=>setChatOpen(false,true);
let chatSending=false;
$("[data-room-chat-form]").onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget,field=form.elements.texto,txt=field.value.trim(),send=form.querySelector('[type="submit"]');
 if(!joined||chatSending||!txt)return;chatSending=true;send.disabled=true;
 try{if(await act("chat_reuniao",{texto:txt})&&field.value.trim()===txt)field.value="";}
 finally{chatSending=false;send.disabled=false;if(chatVisible&&!$("[data-room-chat]").hidden)field.focus();}
};
function renderRoomChat(s){
 const messages=s.chatReuniao||[],last=messages.at(-1)?.id||"",el=$("[data-room-chat-messages]");
 if(last!==lastChat){
  lastChat=last;const doc=el.ownerDocument,atBottom=el.scrollHeight-el.scrollTop-el.clientHeight<60||!el.childNodes.length,fragment=doc.createDocumentFragment();
  for(const m of messages){
   const row=doc.createElement("div"),meta=doc.createElement("div"),name=doc.createElement("b"),body=doc.createElement("p"),time=doc.createElement("time");
   row.classList.toggle("is-own",m.autor===uid);meta.className="meet-chat-message-meta";name.textContent=m.autor===uid?"Você":m.nome;
   if(Number.isFinite(m.hora)){const date=new Date(m.hora);time.dateTime=date.toISOString();time.textContent=date.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});}
   body.textContent=m.texto;meta.append(name,time);row.append(meta,body);fragment.append(row);
  }
  el.replaceChildren(fragment);if(atBottom)el.scrollTop=el.scrollHeight;
 }
 $("[data-chat-empty]").hidden=messages.length>0;
 if(chatVisible&&!$("[data-room-chat]").hidden)lastSeenChat=last;
 const idx=messages.findIndex(m=>m.id===lastSeenChat),unread=messages.slice(idx+1).filter(m=>m.autor!==uid).length,badge=$("[data-chat-badge]");
 const visible=!$("[data-room-chat]").hidden;
 if(badge){badge.hidden=visible||!unread;badge.textContent=unread>99?"99+":String(unread);}
 $("[data-room-chat-count]").textContent=unread&&!visible?String(unread):"";
 if(btn("chat")&&!visible)btn("chat").setAttribute("aria-label",unread?"Abrir chat, "+unread+" mensagens não lidas":"Abrir chat");
}

let fitFrame=null;
function scheduleFit(){if(fitFrame!==null)return;fitFrame=requestAnimationFrame(()=>{fitFrame=null;fitDocument();});}
function fitDocument(){
 const viewport=$("[data-slide]"),img=viewport.querySelector("img"),paper=viewport.querySelector(".meet-doc-paper");
 if(!img?.naturalWidth||!paper||!viewport.clientWidth||!viewport.clientHeight)return;
 const css=viewport.ownerDocument.defaultView.getComputedStyle(viewport);const W=Math.max(1,viewport.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-2),H=Math.max(1,viewport.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom)-2);
 const ratio=img.naturalWidth/img.naturalHeight,mode=docMode==="auto"?(ratio<1?"width":"page"):docMode;
 const base=mode==="width"?(docMode==="auto"&&ratio<1?Math.min(W,920):W):Math.min(W,H*ratio);
 const width=Math.max(1,Math.round(base*docZoom));const height=Math.round(width/ratio),mi=width>W?"0px":"auto",mb=width/ratio<H?"auto":"0px";if(paper.style.width!==width+"px")paper.style.width=width+"px";if(paper.style.height!==height+"px")paper.style.height=height+"px";if(paper.style.marginInline!==mi)paper.style.marginInline=mi;if(paper.style.marginBlock!==mb)paper.style.marginBlock=mb;
 $("[data-doc-zoom-value]").textContent=Math.round(docZoom*100)+"%";
 for(const b of root.querySelectorAll("[data-doc-mode]"))b.setAttribute("aria-pressed",String(b.dataset.docMode===mode));
 for(const b of root.querySelectorAll("[data-doc-zoom]"))b.disabled=Number(b.dataset.docZoom)<0?docZoom<=.5:docZoom>=3;
}
function adjustDoc(mode,zoom){const v=$("[data-slide]");docMode=mode;docZoom=Math.max(.5,Math.min(3,zoom));fitDocument();if(mode==="auto"){v.scrollTop=0;v.scrollLeft=0;}}
for(const b of root.querySelectorAll("[data-doc-mode]"))b.onclick=()=>adjustDoc(b.dataset.docMode,1);
for(const b of root.querySelectorAll("[data-doc-zoom]"))b.onclick=()=>adjustDoc(docMode,Math.round((docZoom+Number(b.dataset.docZoom)*.25)*100)/100);
$("[data-doc-reset]").onclick=()=>adjustDoc("auto",1);
if(typeof ResizeObserver!=="undefined")new ResizeObserver(scheduleFit).observe($("[data-slide]"));

const peopleTabs=[...root.querySelectorAll("[data-people-tab]")];
function selectPeopleTab(key){
 if(!peopleTabs.some(t=>t.dataset.peopleTab===key))return;
 for(const t of peopleTabs){const active=t.dataset.peopleTab===key;t.setAttribute("aria-selected",String(active));t.tabIndex=active?0:-1;}
 for(const p of root.querySelectorAll("[data-people-section]"))p.hidden=p.dataset.peopleSection!==key;
 if(key==="invite")loadInternalInvites();
}
for(const t of peopleTabs){
 t.addEventListener("click",()=>selectPeopleTab(t.dataset.peopleTab));
 t.addEventListener("keydown",e=>{const i=peopleTabs.indexOf(t),n=e.key==="ArrowRight"?(i+1)%peopleTabs.length:e.key==="ArrowLeft"?(i+peopleTabs.length-1)%peopleTabs.length:e.key==="Home"?0:e.key==="End"?peopleTabs.length-1:-1;if(n>=0){e.preventDefault();selectPeopleTab(peopleTabs[n].dataset.peopleTab);peopleTabs[n].focus();}});
}
$("[data-copy-internal-meeting]")?.addEventListener("click",async()=>{
 const link=new URL(roomBase,location.origin).href;
 try{await navigator.clipboard.writeText(link);$("[data-internal-copy-status]").textContent="Link copiado. Somente convidados internos têm acesso.";}catch{$("[data-internal-copy-status]").textContent=link;}
});
let internalInvites=null,internalInviteBusy=false;const internalSelected=new Set();
function renderInternalInvites(){
 const data=internalInvites,box=$("[data-internal-invite-options]");if(!data||!box)return;
 const query=($("[data-internal-invite-search]").value||"").trim().toLocaleLowerCase("pt-BR"),available=new Set(data.disponiveis.map(p=>p.id));
 for(const id of internalSelected)if(!available.has(id))internalSelected.delete(id);
 box.replaceChildren();for(const p of data.disponiveis){if(query&&!p.nome.toLocaleLowerCase("pt-BR").includes(query))continue;
  const row=document.createElement("label"),input=document.createElement("input"),name=document.createElement("span");input.type="checkbox";input.checked=internalSelected.has(p.id);input.disabled=internalInviteBusy;name.textContent=p.nome;input.onchange=()=>{if(input.checked)internalSelected.add(p.id);else internalSelected.delete(p.id);updateInternalInviteButton();};row.append(input,name);box.append(row);
 }
 if(!box.children.length){const p=document.createElement("small");p.textContent="Nenhum colaborador disponível.";box.append(p);}
 const invited=$("[data-internal-invited]");invited.replaceChildren();
 for(const p of data.convidados){const row=document.createElement("div");row.textContent=p.nome+" · "+(state?.participantes.some(x=>x.id===p.id)?"Na reunião":"Convidado");invited.append(row);}
 if(!invited.children.length)invited.textContent="Nenhum outro colaborador convidado.";
 $("[data-internal-invite-list]").hidden=!data.ampliavel;
 updateInternalInviteButton();
}
function updateInternalInviteButton(){const b=$("[data-internal-invite-submit]");if(!b||!internalInvites)return;const n=internalSelected.size;b.disabled=internalInviteBusy||!n||internalInvites.total+n>internalInvites.limite;b.textContent=n?"Adicionar "+n+" selecionado(s)":"Adicionar selecionados";}
async function loadInternalInvites(){
 const info=$("[data-internal-invite-state]");if(!info||internalInviteBusy)return;
 internalInviteBusy=true;info.textContent="Consultando convidados…";try{
 const response=await fetch(roomBase+"convites/",{cache:"no-store",headers:{"X-Requested-With":"fetch"}});if(!response.ok)throw Error();internalInvites=await response.json();info.textContent=internalInvites.ampliavel?internalInvites.total+" / "+internalInvites.limite+" convidados internos":"Escopo original protegido: novos internos não podem ser adicionados nesta sala.";
 }catch{info.textContent="Não foi possível consultar convidados.";}finally{internalInviteBusy=false;renderInternalInvites();}
}
$("[data-internal-invite-search]")?.addEventListener("input",renderInternalInvites);
$("[data-internal-invite-submit]")?.addEventListener("click",async()=>{
 if(internalInviteBusy||!internalSelected.size)return;internalInviteBusy=true;updateInternalInviteButton();const info=$("[data-internal-invite-state]"),body=new URLSearchParams();
 for(const id of internalSelected)body.append("convidados",String(id));
 try{const r=await fetch(roomBase+"convites/",{method:"POST",headers:{"X-CSRF-Token":csrf,"X-Requested-With":"fetch"},body});if(!r.ok){const err=await r.json().catch(()=>({}));throw Error(err.erro||"Não foi possível adicionar.");}const data=await r.json();internalSelected.clear();status(data.adicionados+" convite(s) adicionado(s).");}
 catch(e){status(e.message);}finally{internalInviteBusy=false;await loadInternalInvites();}
});
function renderPeople(s){
 const people=$("[data-people]"),query=($("[data-people-search]")?.value||"").trim().toLocaleLowerCase("pt-BR");
 const filter=$("[data-people-filter]")?.value||"all";
 const sig=JSON.stringify([query,filter,s.rec,s.host,s.orador,s.participantes]);if(sig===peopleSignature)return;const focused=people.ownerDocument.activeElement,focusedMenu=focused&&people.contains(focused)?focused.closest(".meet-person-options[open]"):null;if(focusedMenu&&s.participantes.some(p=>String(p.id)===focusedMenu.dataset.person))return;const opened=new Set([...people.querySelectorAll(".meet-person-options[open]")].map(el=>el.dataset.person));peopleSignature=sig;people.replaceChildren();
 const queue=filaMao(s),rows=[...s.participantes].sort((a,b)=>Number(b.mao)-Number(a.mao)||(a.mao&&b.mao?a.maoDesde-b.maoDesde:0)||Number(b.id===s.orador)-Number(a.id===s.orador)||Number(b.id===s.host)-Number(a.id===s.host)||a.nome.localeCompare(b.nome,"pt-BR"));
 for(const p of rows){
  if(query&&!p.nome.toLocaleLowerCase("pt-BR").includes(query))continue;
  if(filter==="internal"&&p.externo||filter==="external"&&!p.externo||filter==="hand"&&!p.mao)continue;
  const row=document.createElement("div"),avatar=document.createElement("span"),info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("small");
  row.className="meet-person-row";avatar.className="meet-person-avatar";avatar.textContent=p.nome.trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();info.className="meet-person-info";
  name.textContent=p.nome+(p.id===uid?" (você)":"");
  meta.textContent=[p.id===s.host?"Organizador":p.externo?"Convidado externo":"Colaborador",p.id===s.orador?"Com a palavra":"",s.rec==="pending"?(p.consent?"Aceitou gravação":"Aguardando consentimento"):""].filter(Boolean).join(" · ");
  const devices=document.createElement("div");devices.className="people-device-status";for(const [on,kind] of [[p.microfone,"Mic"],[p.camera,"Câmera"]]){const chip=document.createElement("span");chip.className=on?"is-on":"is-off";chip.textContent=kind+(on?" ligado":" desligado");devices.append(chip);}
  if(p.mao){row.classList.add("has-hand");const flag=document.createElement("span");flag.className="meet-person-hand meet-queue-inline";flag.setAttribute("role","img");handMark(flag,core.handPosition(queue,p.id));name.append(flag);}info.append(name,meta);info.append(devices);row.append(avatar,info);
  const options=document.createElement("details"),trigger=document.createElement("summary"),contents=document.createElement("div");options.className="meet-compact-menu meet-person-options";options.dataset.person=String(p.id);options.open=opened.has(String(p.id));trigger.className="btn tiny";trigger.textContent="⋮";trigger.setAttribute("aria-label","Opções para "+p.nome);trigger.title="Opções para "+p.nome;contents.className="meet-compact-options";options.append(trigger,contents);
  if(p.id!==uid){const volume=document.createElement("label"),input=document.createElement("input"),caption=document.createElement("small");volume.className="meet-core-volume";caption.textContent="Volume local · "+Math.round((individualVolume.get(p.id)??1)*100)+"%";input.type="range";input.min="0";input.max="1";input.step=".05";input.value=String(individualVolume.get(p.id)??1);input.setAttribute("aria-label","Volume de "+p.nome);input.oninput=()=>{const v=Number(input.value);individualVolume.set(p.id,v);caption.textContent="Volume local · "+Math.round(v*100)+"%";const t=tiles.get(p.id);if(t)t.v.volume=core.participantVolume(Number($("[data-volume]").value),v);};volume.append(caption,input);contents.append(volume);}
  if(host&&!particular){
    const actions=document.createElement("div");actions.className="meet-person-actions";
    const pass=document.createElement("button");pass.type="button";pass.className="btn tiny";pass.textContent=p.id===s.orador?"Retirar palavra":"Passar palavra";pass.onclick=()=>act("orador",{id:p.id===s.orador?null:p.id});actions.append(pass);
    const more=document.createElement("select");more.setAttribute("aria-label","Mais ações para "+p.nome);for(const [v,t] of [["","Mais…"],...(p.mao?[["baixar_mao","Baixar mão"]]:[]),...(p.id!==uid?[["mutar","Silenciar"]]:[]),...(p.externo?[["remover","Remover convidado"]]:[])]){const option=document.createElement("option");option.value=v;option.textContent=t;more.append(option);}
    if(more.options.length>1){more.onchange=async()=>{const a=more.value;more.value="";if(a==="remover"){if(!confirm("Remover este convidado da reunião?"))return;try{const r=await fetch(roomBase+"externos/decidir/",{method:"POST",headers:{"X-CSRF-Token":csrf,"X-Requested-With":"fetch"},body:new URLSearchParams({id:String(p.id),decisao:"remover"})});if(!r.ok)throw Error("Não foi possível remover.");await poll();}catch(e){status(e.message);}}else if(a)await act(a,{id:p.id});};actions.append(more);}
    contents.append(actions);
  }
  if(contents.children.length)row.append(options);
  people.append(row);
 }
 if(!people.children.length){const p=document.createElement("p");p.className="meet-people-empty";p.textContent="Nenhum participante encontrado.";people.append(p);}
}
$("[data-people]")?.addEventListener("focusout",()=>queueMicrotask(()=>{if(joined&&state)renderPeople(state);}));
$("[data-people-search]")?.addEventListener("input",()=>{if(state)renderPeople(state);});
$("[data-people-filter]")?.addEventListener("change",()=>{if(state)renderPeople(state);});
function updatePresenterClock(s=state){
 const total=$("[data-present-total-time]"),page=$("[data-present-page-time]");if(!total||!page)return;
 const a=s?.apresentacao,key=a?"file:"+a.documento:s?.slides?.length?"text:"+JSON.stringify(s.slides):"",pageKey=key?key+":"+(a?a.indice:s.slide):"";
 const now=Date.now();if(key!==presenterKey){presenterKey=key;presenterStarted=key?now:0;}
 if(pageKey!==presenterPageKey){presenterPageKey=pageKey;presenterPageStarted=pageKey?now:0;}
 const fmt=t=>{const sec=t?Math.max(0,Math.floor((now-t)/1000)):0;return String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");};
 total.textContent=fmt(presenterStarted);page.textContent=fmt(presenterPageStarted);
 const next=$("[data-present-next-text]");
 if(next&&!a){next.hidden=!s?.slides?.length||s.slide+1>=s.slides.length;next.textContent=next.hidden?"":s.slides[s.slide+1];if(s?.slides?.length){const empty=$("[data-present-next-empty]");if(empty){empty.hidden=!next.hidden;empty.textContent="Você está na última página.";}$("[data-present-next]").hidden=true;const key="text:"+JSON.stringify(s.slides)+":"+s.slide;if(notesKey!==key){notesKey=key;$("[data-present-note]").value=notasPrivadas.get(key)||"";}}}
 else if(next)next.hidden=true;
}
$("[data-present-timer-reset]")?.addEventListener("click",()=>{presenterStarted=presenterPageStarted=presenterKey?Date.now():0;updatePresenterClock();});
let demandRendering=null;
function renderPresenterControl(s){
 const panel=$("[data-present-control]");if(!panel)return;
 const control=s.presenterControl||{uid:s.host,versao:0},a=s.apresentacao,active=!!a||!!s.slides.length;
 panel.hidden=!active;
 const name=s.participantes.find(p=>p.id===control.uid)?.nome||(control.uid===s.host?"Organizador":"Participante");
 const pending=control.pendente;
 $("[data-present-control-name]").textContent=(control.uid===uid?"Você está com o controle":"Controle: "+name)+(pending?" · Preparando página "+(pending.indice+1)+"…":control.aviso?" · "+control.aviso:"");
 const cancel=$("[data-present-demand-cancel]");if(cancel)cancel.hidden=!pending||!(host||control.uid===uid);
 const select=$("[data-present-delegate]");if(select){
  const eligible=s.participantes.filter(p=>!p.externo&&p.id>0&&p.id!==s.host);
  const signature=JSON.stringify([eligible.map(p=>[p.id,p.nome]),control.uid]);
  if(select.dataset.signature!==signature){select.dataset.signature=signature;select.replaceChildren();const option=panel.ownerDocument.createElement("option");option.value=String(s.host);option.textContent="Organizador";select.append(option);
   for(const p of eligible){const o=panel.ownerDocument.createElement("option");o.value=String(p.id);o.textContent=p.nome;select.append(o);}select.value=String(control.uid);}
 }
 const giveBack=$("[data-present-give-back]");if(giveBack)giveBack.hidden=control.uid!==uid||host;
 const nav=$("[data-present-cache-nav]");if(nav){
  nav.hidden=host||control.uid!==uid||!active;
  const cached=new Set((a?.paginas||[]).map(p=>p.indice)),ownerOnline=s.participantes.some(p=>p.id===s.host);
  const options=a?(ownerOnline&&!a.bibliotecaSalva?Array.from({length:a.total},(_,i)=>i):[...cached]):s.slides.map((_,i)=>i),current=a?a.indice:s.slide;
  const sig=JSON.stringify([options,[...cached],current,a?.documento]);if(nav.dataset.signature!==sig){nav.dataset.signature=sig;nav.replaceChildren();
   for(const i of options){const o=panel.ownerDocument.createElement("option");o.value=String(i);o.textContent="Página "+(i+1)+(a&&!cached.has(i)?" · sob demanda":"");nav.append(o);}nav.value=String(current);}
  nav.disabled=!!pending;$("[data-present-cache-go]").hidden=nav.hidden;$("[data-present-cache-go]").disabled=nav.hidden||!options.length||!!pending;
 }
}
$("[data-present-delegate-apply]")?.addEventListener("click",()=>{if(joined&&host&&state?.presenterControl)act("presenter_controle",{usuario:Number($("[data-present-delegate]").value),versao:state.presenterControl.versao});});
$("[data-present-give-back]")?.addEventListener("click",()=>{if(joined&&state?.presenterControl?.uid===uid)act("presenter_controle",{usuario:state.host,versao:state.presenterControl.versao});});
$("[data-present-cache-go]")?.addEventListener("click",()=>{if(!joined||state?.presenterControl?.uid!==uid||state.presenterControl.pendente)return;const a=state.apresentacao,indice=Number($("[data-present-cache-nav]").value),cached=!a||a.paginas?.some(p=>p.indice===indice);act(cached?"presenter_pagina_cache":"presenter_pedir_pagina",{versao:state.presenterControl.versao,documento:a?.documento??null,pagina:a?.id??state.slide,indice});});
$("[data-present-demand-cancel]")?.addEventListener("click",()=>{const control=state?.presenterControl;if(joined&&control?.pendente&&(host||control.uid===uid))act("presenter_cancelar_pagina",{versao:control.versao,pedido:control.pendente.id});});
async function renderDemandPage(){
 const control=state?.presenterControl,p=control?.pendente;
 if(!host||!joined||!p||demandRendering||apresentacaoOcupada)return;
 const key={epoch,id:p.id};demandRendering=key;apresentacaoOcupada=true;
 const current=()=>joined&&epoch===key.epoch&&state?.presenterControl?.pendente?.id===key.id;
 try{
  const doc=bibliotecaLocal.find(x=>x.documento===p.documento);
  if(!doc||!window.ZenMeetImport)throw Error("Arquivo original indisponível.");
  progresso("Preparando página "+(p.indice+1)+" para o apresentador…");
  const canvas=await doc.render(p.indice),jpeg=await window.ZenMeetImport.jpeg(canvas);
  if(!current())return;
  const s=await request("presenter_entregar_pagina",{pedido:p.id,versao:state.presenterControl.versao,documento:p.documento,nome:doc.nome,total:doc.total,indice:p.indice,jpeg});
  if(joined&&epoch===key.epoch){await apply(s);atualizarBiblioteca();progresso("Página solicitada sincronizada.");}
 }catch(e){
  if(current()){try{const s=await request("presenter_falhar_pagina",{pedido:p.id,versao:state.presenterControl.versao});if(joined&&epoch===key.epoch)await apply(s);}catch{}}
  if(joined&&epoch===key.epoch)progresso(e.message);
 }finally{if(demandRendering===key){demandRendering=null;apresentacaoOcupada=false;}}
}
function renderState(s){
 s=core.mergeChat(state,s);
 const oldScreen=state?.telaAnotacoes,newScreen=s.telaAnotacoes;
 if(oldScreen&&newScreen){if(newScreen.versao<oldScreen.versao)s.telaAnotacoes=oldScreen;else if(newScreen.versao===oldScreen.versao&&!newScreen.itens)newScreen.itens=oldScreen.itens||[];}
 if(state?.boardShare&&(!s.boardShare||s.boardShare.versao<state.boardShare.versao))s.boardShare=state.boardShare;
 if(state?.presenterControl&&s.presenterControl&&s.presenterControl.versao<state.presenterControl.versao){s.presenterControl=state.presenterControl;s.apresentacao=state.apresentacao;s.slides=state.slides;s.slide=state.slide;}
 if(s.boardVer<boardVer){s.boardVer=boardVer;s.board=state?.board||[];s.boardHistory=state?.boardHistory;}else if(!s.board)s.board=state?.board||[];state=s;renderPresenterControl(s);updatePresenterClock(s);const me=s.participantes.find(p=>p.id===uid);
 renderPeople(s);
 const raised=filaMao(s),speaker=$("[data-speaker-status]");
 for(const el of root.querySelectorAll("[data-chat-hands]"))handMark(el,raised.length,true);const next=$("[data-next-speaker]");if(next){next.hidden=!raised.length;next.textContent=raised.length?"Passar palavra a "+raised[0].nome:"Passar palavra ao próximo";}
 if(speaker){const p=s.participantes.find(p=>p.id===s.orador);speaker.hidden=!p;speaker.textContent=p?"Com a palavra: "+p.nome:"";}
 const clear=$("[data-clear-speaker]");if(clear)clear.hidden=s.orador==null;
 const capacity=$("[data-live-capacity]");if(capacity)capacity.textContent=s.participantes.length+" / "+s.limite+" participantes";const dockCapacity=$("[data-dock-capacity]");if(dockCapacity)dockCapacity.textContent=s.participantes.length+" / "+s.limite+" participantes";
 if($("[data-people-count]"))$("[data-people-count]").textContent=String(s.participantes.length);if($("[data-people-hands]"))$("[data-people-hands]").textContent=String(raised.length);if($("[data-people-summary]"))$("[data-people-summary]").textContent=s.participantes.length+" de "+s.limite+" vagas ocupadas";if(particular){const callState=s.chamada+":"+s.participantes.length;if(lastCallState!==callState){lastCallState=callState;status(s.chamada==="aceita"&&s.participantes.length===2?"Chamada em andamento":"Aguardando o outro participante…");}}
 if(me&&me.mute!==mutedSeq){mutedSeq=me.mute;deviceEpoch++;stopMic();syncTracks().catch(()=>{});status("O organizador silenciou seu microfone. Você pode reativá-lo quando desejar.");}
 ownHandPosition(raised);
 if(s.boardVer!==boardVer){boardVer=s.boardVer;drawBoard();}
 const slide=$("[data-slide]"),a=s.apresentacao;const annotationInfo=$("[data-annotation-info]");if(annotationInfo){const canAnnotate=!!a&&(host||root.dataset.external!=="1"&&(a.anotacoes?.liberado||a.anotacoes?.autorizados?.includes(uid)));annotationInfo.hidden=canAnnotate||(!a&&!s.slides.length);annotationInfo.textContent=a?"Anotações disponíveis após autorização do organizador.":"Anotações: importe um arquivo para desenhar sobre as páginas.";}atualizarConsulta(a); $("[data-rail-count]").textContent="("+s.participantes.length+")";renderRoomChat(s);
 if(a){
   if(ultimaPagina!==a.id){const img=slide.ownerDocument.createElement("img"),wrap=slide.ownerDocument.createElement("div");wrap.className="meet-doc-paper";wrap.append(img);img.alt=a.nome+" · página "+(a.indice+1);img.onload=()=>{if(ultimaPagina===a.id){fitDocument();}};img.onerror=()=>{if(ultimaPagina===a.id){ultimaPagina=null;}};const first=docIdentity!==a.documento||!ultimaPagina;if(first){docMode="auto";docZoom=1;docIdentity=a.documento;railHidden=true;focusPresentation=false;for(const d of root.querySelectorAll("[data-present-import],[data-text-import]")){d.open=false;d.hidden=true;}}slide.replaceChildren(wrap);annotations.attach(wrap,img);slide.classList.add("meet-file-page");$("[data-doc-toolbar]").hidden=false;slide.scrollTop=0;slide.scrollLeft=0;if(first&&$("[data-slides-panel]").hidden&&!particular&&$("[data-board-panel]").hidden)openPanel("slides");ultimaPagina=a.id;img.src=roomBase+"apresentacao/"+a.id+"/";}
   $("[data-present-name]").textContent=a.nome;$("[data-slide-num]").textContent=(a.indice+1)+" / "+a.total;annotations.update(a);
 }else{
   if(ultimaPagina||slide.classList.contains("meet-file-page")){ultimaPagina=null;docIdentity=null;slide.classList.remove("meet-file-page");$("[data-doc-toolbar]").hidden=true;docMode="auto";docZoom=1;annotations.update(null);for(const d of root.querySelectorAll("[data-present-import],[data-text-import]"))d.hidden=false;if(!s.slides.length&&!$("[data-slides-panel]").hidden)openPanel(null);}
   if(!s.slides.length)delete slide.dataset.opened;slide.textContent=s.slides[s.slide]||"Nenhuma apresentação publicada.";  $("[data-present-name]").textContent=s.slides.length?"Slides de texto":"Apresentação";$("[data-slide-num]").textContent=s.slides.length?(s.slide+1)+" / "+s.slides.length:"";
   if(!particular&&s.slides.length&&slide.dataset.opened!=="1"){slide.dataset.opened="1";if($("[data-slides-panel]").hidden&&$("[data-board-panel]").hidden)openPanel("slides");}
 }
 if(host&&!particular){const locked=s.presenterControl?.uid!==uid;const local=a&&bibliotecaLocal.find(d=>d.documento===a.documento);if(local){arquivoApresentado=local;local.indice=a.indice;}else if(a?.bibliotecaSalva){arquivoApresentado=null;const jump=$("[data-present-jump]");if(jump){jump.max=a.total;if(jump.ownerDocument.activeElement!==jump)jump.value=a.indice+1;}}
 if(btn("prev"))btn("prev").disabled=locked||(a?((!local&&!a.bibliotecaSalva)||a.indice===0):s.slide<=0);if(btn("next"))btn("next").disabled=locked||(a?((!local&&!a.bibliotecaSalva)||a.indice+1>=a.total):s.slide+1>=s.slides.length);}
 const rec=$("[data-rec-status]");rec.hidden=s.rec==="off";rec.textContent=s.rec==="on"?"● Gravação em andamento":"Aguardando consentimento";$("[data-rec-dock]").textContent=s.rec==="on"?"● REC":s.rec==="pending"?"Consentimento":"";
 $("[data-consent]").hidden=!(s.rec==="pending"&&!me?.consent);if(btn("withdraw"))btn("withdraw").hidden=s.rec!=="on";
 if(host)label("rec",s.rec==="pending"?s.participantes.every(p=>p.consent)?"Iniciar gravação":"Cancelar pedido":s.rec==="on"?"Parar gravação":"Solicitar gravação",s.rec!=="off");
 if(s.rec!=="on"&&recorder?.state==="recording")recorder.stop();syncBoardSharing(s);presentationLayout();layoutTiles();
}
async function apply(s,withSignals=false){
 if(!s||!joined)return;renderState(s);
 if(host)renderDemandPage().catch(()=>{});
 if(sfu){paginas();return;}
 if(!withSignals)return;
 const others=s.participantes.filter(p=>p.id!==uid);
 for(const [id,p] of peers)if(!others.some(o=>o.id===id&&o.instancia===p.instance))destroyPeer(id);
 for(const o of others)if(!peers.has(o.id))try{await createPeer(o);}catch(e){destroyPeer(o.id);status("Não foi possível conectar um participante: "+e.message);}
 for(const msg of s.sinais||[])try{await receive(msg);}catch(e){status("Falha na negociação de mídia: "+e.message);}layoutTiles();
}
let lastPollOK=0,nextPollAt=0;
function reconnectNotice(message){const el=$("[data-core-reconnect]");el.hidden=!message;$("[data-core-reconnect-text]").textContent=message||"";}
async function poll(force=false){
 if(!joined||polling||(!force&&Date.now()<nextPollAt))return;polling=true;const e=epoch;
 try{
  const started=performance.now(),s=await request("poll",{boardVer,anotVer:annotations.version(),telaVer:state?.telaAnotacoes?.versao??-1,chatVer:state?.chatVer??-1});if(!joined||epoch!==e)return;pollLatency=performance.now()-started;
  const recovered=failures>0;lastPollOK=Date.now();failures=0;nextPollAt=0;reconnectNotice("");
  await apply(s,true);if(recovered)status("Conexão com a sala restabelecida.");
 }catch(err){
  if(!joined||epoch!==e)return;
  if([401,403,404,409].includes(err.status)){cleanup();status("Acesso à sala encerrado. Entre novamente se ainda estiver autorizado.");return;}
  failures++;nextPollAt=Date.now()+core.nextPollDelay(failures);
  if(Date.now()-lastPollOK>=45000){cleanup();status("Não foi possível restabelecer a conexão. Entre novamente na reunião.");return;}
  reconnectNotice("Conexão com a sala instável · tentando restabelecer ("+failures+").");
 }finally{polling=false;}
}
$("[data-core-retry]").addEventListener("click",()=>poll(true));
window.addEventListener("online",()=>poll(true));
async function act(a,d={}){try{const s=await request(a,d);await apply(s);return true;}catch(e){status(e.message,"error");return false;}}
function stopMic(){mic?.getTracks().forEach(t=>t.stop());mic=null;micTrack?.stop();micTrack=null;inputCtx?.close().catch(()=>{});inputCtx=null;gain=null;micAnalyser=null;label("mic","Ativar microfone",false);updatePrePreview();}
async function startMic(){
 const token=deviceEpoch,selected=$("[data-mic]").value;
 const s=await navigator.mediaDevices.getUserMedia({audio:core.audioConstraints(mediaPrefs,selected),video:false});
 if(token!==deviceEpoch){s.getTracks().forEach(t=>t.stop());return;}
 let ac;
 try{
  ac=new AudioContext();await ac.resume();const g=ac.createGain(),an=ac.createAnalyser(),dst=ac.createMediaStreamDestination();g.gain.value=Number($("[data-gain]").value);an.fftSize=512;
  ac.createMediaStreamSource(s).connect(g);g.connect(an);an.connect(dst);
  if(token!==deviceEpoch){s.getTracks().forEach(t=>t.stop());dst.stream.getTracks().forEach(t=>t.stop());await ac.close();return;}
  stopMic();mic=s;inputCtx=ac;gain=g;micAnalyser=an;micTrack=dst.stream.getAudioTracks()[0];
  const track=s.getAudioTracks()[0];track.onended=()=>{if(mic===s){stopMic();status("Microfone desconectado. Selecione outro dispositivo e ative-o novamente.");preStatus("Microfone desconectado. Selecione outro dispositivo.");if(joined)syncTracks().catch(()=>{});devices().catch(()=>{});}};
  label("mic","Mutar microfone",true);if(joined)await syncTracks();updatePrePreview();await devices().catch(()=>{});
 }catch(e){if(mic!==s){s.getTracks().forEach(t=>t.stop());ac?.close().catch(()=>{});}throw e;}
}
async function startCamera(){
 const token=deviceEpoch,selected=$("[data-cam]").value;
 const s=await navigator.mediaDevices.getUserMedia({video:core.videoConstraints(mediaPrefs.quality,selected),audio:false});
 if(token!==deviceEpoch){s.getTracks().forEach(t=>t.stop());return;}
 camera?.getTracks().forEach(t=>t.stop());camera=s;adaptive=core.adaptiveState(mediaPrefs.quality);adaptiveError="";for(const p of peers.values())p.videoCounters=null;adaptiveLabel();s.getVideoTracks()[0].onended=()=>{if(camera===s){stopCamera();status("Câmera desconectada. Selecione outro dispositivo e ative-o novamente.");preStatus("Câmera desconectada. Selecione outro dispositivo.");if(joined)syncTracks().catch(()=>{});devices().catch(()=>{});}};
 label("cam","Desligar câmera",true);if(joined)await syncTracks();updatePrePreview();await devices().catch(()=>{});
}
function stopCamera(){camera?.getTracks().forEach(t=>t.stop());camera=null;adaptive=core.adaptiveState(mediaPrefs.quality);adaptiveError="";adaptiveLabel();label("cam","Ativar câmera",false);updatePrePreview();}
async function stopShare(){liberarVideo();share?.getTracks().forEach(t=>t.stop());share=null;if(state?.telaAnotacoes?.autor===uid)renderScreenMarks();label("share","Compartilhar tela",false);await syncTracks();}
const deviceSelectors={audioinput:"[data-mic]",videoinput:"[data-cam]",audiooutput:"[data-output]"};
const preSelect=k=> $('[data-pre-device="'+k+'"]');
const preStatus=(t,kind="info")=>{const e=$("[data-pre-status]");if(e){e.dataset.kind=kind;e.textContent=t;}};
function updatePrePreview(){
 const v=$("[data-pre-video]"),a=$("[data-pre-avatar]");if(!v)return;
 const on=!!camera&&!joined;v.hidden=!on;a.hidden=on;
 if(on){if(v.srcObject!==camera)v.srcObject=camera;v.play().catch(()=>{});}else v.srcObject=null;
 $("[data-pre-camera-status]").textContent=on?"Prévia local · não transmitida":"Câmera desligada";
 for(const k of ["mic","cam"]){const b=$('[data-pre-toggle="'+k+'"]'),active=k==="mic"?!!mic:!!camera;b.setAttribute("aria-pressed",String(active));const title=(active?"Desligar ":"Ativar ")+(k==="mic"?"microfone":"câmera");b.title=title;b.setAttribute("aria-label",title);}
 if(!micAnalyser)$("[data-pre-meter]").value=0;
}
function startMeter(){
 clearInterval(meterTimer);let data=null;meterTimer=setInterval(()=>{const m=$("[data-pre-meter]");if(joined||!micAnalyser){if(Number(m.value)!==0)m.value=0;return;}if(data?.length!==micAnalyser.fftSize)data=new Float32Array(micAnalyser.fftSize);micAnalyser.getFloatTimeDomainData(data);const rms=Math.sqrt(data.reduce((n,v)=>n+v*v,0)/data.length);m.value=Math.min(1,rms*4);},100);
}
async function devices(){
 if(!navigator.mediaDevices?.enumerateDevices){const message="Dispositivos indisponíveis. Use HTTPS e um navegador compatível.";preStatus(message,"error");throw Error(message);}
 const list=await navigator.mediaDevices.enumerateDevices();
 for(const [kind,sel] of Object.entries(deviceSelectors)){
  const s=$(sel),p=preSelect(kind),actual=kind==="audioinput"?mic?.getAudioTracks()[0]?.getSettings().deviceId:kind==="videoinput"?camera?.getVideoTracks()[0]?.getSettings().deviceId:outputId,val=s.value||actual||"";
  const items=[["Padrão do sistema",""],...list.filter(d=>d.kind===kind&&d.deviceId).map((d,i)=>[d.label||("Dispositivo "+(i+1)),d.deviceId])];
  // Mantém a saída escolhida pelo seletor de permissões, mesmo quando não enumerada.
  if(kind==="audiooutput"&&outputId&&!items.some(x=>x[1]===outputId))items.push(["Saída selecionada",outputId]);
  for(const field of [s,p]){field.replaceChildren(...items.map(([label,id])=>new Option(label,id)));field.value=items.some(x=>x[1]===val)?val:"";}
 }
 const support=typeof HTMLMediaElement.prototype.setSinkId==="function";
 $("[data-output]").disabled=!support;preSelect("audiooutput").disabled=!support;
 $("[data-pre-output-choose]").hidden=!support||typeof navigator.mediaDevices.selectAudioOutput!=="function";
 if(!support)$("[data-pre-output-test]").title="O teste usa a saída padrão do sistema.";
}
async function escolherSaida(id){
 const previous=outputId;outputId=id;
 try{for(const [pid,t] of tiles)if(pid!==uid&&t.v.setSinkId)await t.v.setSinkId(id);}
 catch(e){outputId=previous;for(const [pid,t] of tiles)if(pid!==uid&&t.v.setSinkId)await t.v.setSinkId(previous).catch(()=>{});throw e;}
 $("[data-output]").value=id;preSelect("audiooutput").value=id;
}
async function preOperacao(fn){if(preBusy||busy||joined||outputTestBusy||settingsBusy)return;preBusy=true;const skeleton=$("[data-device-skeleton]");if(skeleton)skeleton.hidden=false;const fields=$(".meet-pre-settings");fields.setAttribute("aria-busy","true");const join=$("[data-join]"),was=join.disabled;join.disabled=true;for(const b of root.querySelectorAll("[data-pre-toggle],[data-pre-refresh],[data-pre-device],[data-pre-output-choose]"))b.disabled=true;
 try{await fn();preStatus("Dispositivos preparados. Você pode entrar com áudio e vídeo desligados ou ligados.","success");}
 catch(e){preStatus(e.message||"Não foi possível acessar o dispositivo.","error");}
 finally{preBusy=false;fields.setAttribute("aria-busy","false");if(skeleton)skeleton.hidden=true;join.disabled=was;for(const b of root.querySelectorAll("[data-pre-toggle],[data-pre-refresh],[data-pre-device],[data-pre-output-choose]"))b.disabled=false;preSelect("audiooutput").disabled=typeof HTMLMediaElement.prototype.setSinkId!=="function";updatePrePreview();}
}
for(const b of root.querySelectorAll("[data-pre-toggle]"))b.onclick=()=>preOperacao(async()=>{if(!navigator.mediaDevices?.getUserMedia)throw Error("O navegador não permite acessar dispositivos.");if(b.dataset.preToggle==="mic"){if(mic)stopMic();else await startMic();}else{if(camera)stopCamera();else await startCamera();}});
for(const [kind,sel] of Object.entries(deviceSelectors))preSelect(kind).onchange=()=>{const v=preSelect(kind).value;preOperacao(async()=>{const old=$(sel).value;$(sel).value=v;try{if(kind==="audioinput"&&mic)await startMic();else if(kind==="videoinput"&&camera)await startCamera();else if(kind==="audiooutput")await escolherSaida(v);}catch(e){$(sel).value=old;preSelect(kind).value=old;throw e;}});};
$("[data-pre-refresh]").onclick=()=>preOperacao(devices);
$("[data-pre-output-choose]").onclick=()=>preOperacao(async()=>{const d=await navigator.mediaDevices.selectAudioOutput();await escolherSaida(d.deviceId);await devices();});
$("[data-pre-output-test]").onclick=async()=>{
 if(outputTestBusy||preBusy||busy||joined||settingsBusy)return;outputTestBusy=true;const b=$("[data-pre-output-test]"),join=$("[data-join]"),was=join.disabled;b.disabled=true;join.disabled=true;let ac,audio;
 try{
  ac=new AudioContext();const dest=ac.createMediaStreamDestination(),o=ac.createOscillator(),g=ac.createGain();audio=new Audio();audio.srcObject=dest.stream;audio.volume=Number($("[data-pre-volume]").value);if(audio.setSinkId)await audio.setSinkId(outputId);
  o.frequency.value=520;g.gain.value=.07;o.connect(g).connect(dest);await ac.resume();await audio.play();o.start();o.stop(ac.currentTime+.6);await new Promise(resolve=>setTimeout(resolve,700));preStatus("Teste reproduzido na saída selecionada.");
 }catch(e){preStatus("Teste de áudio: "+e.message);}
 finally{audio?.pause();if(audio)audio.srcObject=null;await ac?.close().catch(()=>{});b.disabled=false;join.disabled=was;outputTestBusy=false;}
};
function syncRanges(){
 for(const [pre,live,applyValue] of [["[data-pre-gain]","[data-gain]",v=>{if(gain)gain.gain.value=v;}],["[data-pre-volume]","[data-volume]",v=>{for(const [id,t] of tiles)if(id!==uid)t.v.volume=core.participantVolume(v,individualVolume.get(id));}]])for(const [from,to] of [[pre,live],[live,pre]])$(from).oninput=()=>{$(to).value=$(from).value;applyValue(Number($(from).value));};
}
function renderMediaPreferences(){for(const el of root.querySelectorAll("[data-core-adaptive]"))el.checked=mediaPrefs.adaptive;adaptiveLabel();for(const el of root.querySelectorAll("[data-core-quality]"))el.value=mediaPrefs.quality;for(const el of root.querySelectorAll("[data-core-audio]"))el.checked=mediaPrefs[el.dataset.coreAudio];}
let settingsBusy=false;
async function changeMediaPreferences(delta,scope){
 if(settingsBusy||actionBusy||preBusy||busy||outputTestBusy){renderMediaPreferences();return;}
 settingsBusy=true;const old=mediaPrefs;mediaPrefs=core.preferences({...old,...delta});renderMediaPreferences();
 try{
  await cameraAdjustment.catch(()=>{});
  if(delta.quality){if(camera)await startCamera();else{adaptive=core.adaptiveState(mediaPrefs.quality);adaptiveError="";adaptiveLabel();}}
  else if(Object.hasOwn(delta,"adaptive")){
   if(camera&&!mediaPrefs.adaptive)await camera.getVideoTracks()[0].applyConstraints(core.cameraConstraints(mediaPrefs.quality,mediaPrefs.quality));
   adaptive=core.adaptiveState(mediaPrefs.quality);adaptiveError="";for(const p of peers.values())p.videoCounters=null;adaptiveLabel();
  }else if(!delta.quality&&mic)await startMic();
  try{localStorage.setItem(mediaKey,JSON.stringify(mediaPrefs));}catch{}
  (scope==="pre"?preStatus:status)("Preferências de mídia atualizadas.");
 }catch(e){mediaPrefs=old;renderMediaPreferences();(scope==="pre"?preStatus:status)("Não foi possível aplicar: "+e.message);}
 finally{settingsBusy=false;}
}
for(const el of root.querySelectorAll("[data-core-adaptive]"))el.onchange=()=>changeMediaPreferences({adaptive:el.checked},el.dataset.coreAdaptive);
for(const el of root.querySelectorAll("[data-core-quality]"))el.onchange=()=>changeMediaPreferences({quality:el.value},el.dataset.coreQuality);
for(const el of root.querySelectorAll("[data-core-audio]"))el.onchange=()=>changeMediaPreferences({[el.dataset.coreAudio]:el.checked},el.dataset.coreScope);
renderMediaPreferences();syncRanges();updatePrePreview();startMeter();preOperacao(devices);let deviceChangeTimer=0;navigator.mediaDevices?.addEventListener?.("devicechange",()=>{clearTimeout(deviceChangeTimer);deviceChangeTimer=setTimeout(()=>devices().catch(()=>{}),350);});
const boardSpace=window.ZenWhiteboard,boardViewport=$("[data-board-viewport]");let boardPointer=null,boardTool="pen",boardSelected=null,boardLink=null,boardGesture=null,boardBusy=false,boardOptionsSignature="",boardSelectedRevision=null;
const boardMulti=new Set();let boardZoom=1,boardGrid=false,boardInspectorOpen=false;
const boardScroll=$("[data-board-scroll]");
function selectedNodes(){return objects().filter(o=>boardMulti.has(o.id)&&boardSpace.isNode(o));}
function resetBoardView(){boardInspectorOpen=false;boardViewport.scrollLeft=0;boardViewport.scrollTop=0;boardMulti.clear();boardZoom=1;boardGrid=false;$("[data-board-grid]").checked=false;$("[data-board-zoom-label]").textContent="100%";}
function expandBoardSelection(ids){const all=objects(),set=new Set(ids),groups=new Set(all.filter(o=>set.has(o.id)&&o.grupo).map(o=>o.grupo));for(const o of all)if(o.grupo&&groups.has(o.grupo))set.add(o.id);return [...set];}
function selectionSet(ids){boardMulti.clear();for(const id of expandBoardSelection(ids))boardMulti.add(id);boardSelected=boardMulti.size===1?[...boardMulti][0]:null;boardSelectedRevision=null;drawBoard();}
function positionChanges(items){return items.map(o=>({id:o.id,rev:o.rev,x:o.x,y:o.y}));}
async function organizeBoard(next){
 const previous=next.map(o=>objects().find(x=>x.id===o.id));
 if(!next.length||previous.some((o,i)=>!editable(o)||!boardSpace.isNode(o)||o.rev!==next[i].rev)){status("Seleção desatualizada ou sem permissão para mover.");return false;}
 if(!next.some((o,i)=>Math.abs(o.x-previous[i].x)>1e-8||Math.abs(o.y-previous[i].y)>1e-8))return false;
 return boardAct("fluxo_organizar",{itens:positionChanges(next)});
}
async function boardHistory(undo){
 if(boardBusy||!joined)return;
 const op=undo?"undo":"redo";
 if(state?.boardHistory?.[op]!==uid)return;
 if(await boardAct(undo?"quadro_undo":"quadro_redo",{boardVer:state.boardVer}))selectionSet([]);
}
function refreshBoardPro(){
 const live=new Set((state?.board||[]).map(o=>o.id));for(const id of boardMulti)if(!live.has(id))boardMulti.delete(id);
 if(boardSelected&&!boardMulti.has(boardSelected))boardSelected=null;else if(boardMulti.size===1)boardSelected=[...boardMulti][0];
 const selected=selectedNodes(),group=$("[data-board-organize]");
 group.hidden=boardTool!=="select"||selected.length===0;
 $("[data-board-selection]").textContent=selected.length+" selecionado"+(selected.length===1?"":"s");
 $("[data-board-align]").disabled=boardBusy||selected.length<2||selected.some(o=>!editable(o)||o.grupo);
 const structure=$("[data-board-structure]"),valid=joined&&!boardBusy&&selected.length>0&&selected.length<=50&&selected.every(editable);
 structure.disabled=!valid;
 for(const opt of structure.options){if(opt.value==="group")opt.disabled=selected.length<2||selected.some(o=>o.grupo);else if(opt.value==="ungroup")opt.disabled=!selected.some(o=>o.grupo);}

 $("[data-board-undo]").disabled=boardBusy||!joined||state?.boardHistory?.undo!==uid;$("[data-board-redo]").disabled=boardBusy||!joined||state?.boardHistory?.redo!==uid;
 $("[data-board-model]").disabled=boardBusy||!joined;$("[data-board-export]").disabled=!joined;
}
const boardImages=new Map();
function boardImage(o){
 let entry=boardImages.get(o.jpeg);if(entry)return entry;
 const img=new Image();entry={img,ready:false};boardImages.set(o.jpeg,entry);
 entry.promise=new Promise(resolve=>{img.onload=()=>{entry.ready=true;resolve(true);if(joined&&boardImages.get(o.jpeg)===entry)drawBoard();};img.onerror=()=>resolve(false);});
 img.src="data:image/jpeg;base64,"+o.jpeg;return entry;
}
function syncBoardImages(){const keys=new Set((state?.board||[]).filter(o=>o.tipo==="imagem").map(o=>o.jpeg));for(const key of boardImages.keys())if(!keys.has(key))boardImages.delete(key);}
async function readyBoardImages(){const version=state?.boardVer,session=epoch;const ok=await Promise.all((state?.board||[]).filter(o=>o.tipo==="imagem").map(o=>boardImage(o).promise));if(!joined||epoch!==session||state?.boardVer!==version)throw Error("Quadro atualizado. Tente exportar novamente.");if(ok.some(v=>!v))throw Error("Uma imagem não pôde ser carregada.");}
function focusBoardTool(){root.querySelector('[data-board-quick][aria-pressed="true"]')?.focus();}
function renderBoard(target,preview=false){
 const ctx=target.getContext("2d"),{WIDTH,HEIGHT}=boardSpace;ctx.setTransform(target.width/WIDTH,0,0,target.height/HEIGHT,0,0);ctx.fillStyle="#ffffff";ctx.fillRect(0,0,WIDTH,HEIGHT);
 if(preview&&boardGrid){ctx.save();ctx.strokeStyle="#e4e9f0";ctx.lineWidth=.7;ctx.beginPath();for(let x=20;x<WIDTH;x+=20){ctx.moveTo(x,0);ctx.lineTo(x,HEIGHT);}for(let y=22;y<HEIGHT;y+=22){ctx.moveTo(0,y);ctx.lineTo(WIDTH,y);}ctx.stroke();ctx.restore();}
 const moved=new Map((preview?boardGesture?.movingGroup||[]:[]).map(o=>[o.id,o]));if(preview&&boardGesture?.resizePreview)moved.set(boardGesture.resizePreview.id,boardGesture.resizePreview);
 const items=(state?.board||[]).filter(o=>o.id).map(o=>moved.get(o.id)||o);
 if(preview&&boardGesture?.draft)items.push(boardGesture.draft);
 boardSpace.draw(ctx,items,preview?(boardMulti.size?boardMulti:boardSelected||boardLink):null,o=>{const entry=boardImage(o);return entry.ready?entry.img:null;});
 for(const s of [...(state?.board||[]),...(preview&&drawStroke?[drawStroke]:[])].filter(s=>Array.isArray(s.pontos))){
  ctx.strokeStyle=s.cor;ctx.fillStyle=s.cor;ctx.lineWidth=3;ctx.lineCap="round";ctx.lineJoin="round";ctx.beginPath();
  s.pontos.forEach(([x,y],i)=>{const a=x*WIDTH,b=y*HEIGHT;i?ctx.lineTo(a,b):ctx.moveTo(a,b);});ctx.stroke();
  if(s.pontos.length&&s.pontos.every(([x,y])=>x===s.pontos[0][0]&&y===s.pontos[0][1])){ctx.beginPath();ctx.arc(s.pontos[0][0]*WIDTH,s.pontos[0][1]*HEIGHT,1.5,0,Math.PI*2);ctx.fill();}
 }
 if(preview&&boardTool==="select"){ctx.save();ctx.strokeStyle="#345fc9";ctx.lineWidth=1.5;ctx.setLineDash([5,4]);for(const s of items.filter(o=>boardMulti.has(o.id)&&Array.isArray(o.pontos))){const xs=s.pontos.map(p=>p[0]*WIDTH),ys=s.pontos.map(p=>p[1]*HEIGHT);ctx.strokeRect(Math.min(...xs)-4,Math.min(...ys)-4,Math.max(...xs)-Math.min(...xs)+8,Math.max(...ys)-Math.min(...ys)+8);}ctx.restore();const o=items.find(o=>o.id===boardSelected);if(o&&boardSpace.isNode(o)&&!o.grupo&&editable(o)){const rect=canvas.getBoundingClientRect();if(rect.width&&rect.height){const hw=4*WIDTH/rect.width,hh=4*HEIGHT/rect.height;ctx.save();ctx.fillStyle="#fff";ctx.strokeStyle="#345fc9";ctx.lineWidth=Math.max(WIDTH/rect.width,HEIGHT/rect.height);for(const h of boardSpace.resizeHandles(o)){ctx.fillRect(h.x*WIDTH-hw,h.y*HEIGHT-hh,hw*2,hh*2);ctx.strokeRect(h.x*WIDTH-hw,h.y*HEIGHT-hh,hw*2,hh*2);}ctx.restore();}}}
 if(preview&&boardGesture?.marquee){const [a,b]=boardGesture.marquee;ctx.save();ctx.strokeStyle="#345fc9";ctx.fillStyle="#345fc91a";ctx.lineWidth=1.5;ctx.setLineDash([5,3]);const x=Math.min(a[0],b[0])*WIDTH,y=Math.min(a[1],b[1])*HEIGHT,w=Math.abs(a[0]-b[0])*WIDTH,h=Math.abs(a[1]-b[1])*HEIGHT;ctx.fillRect(x,y,w,h);ctx.strokeRect(x,y,w,h);ctx.restore();}
}
function drawBoard(){syncBoardImages();renderBoard(canvas,true);refreshBoardInspector();refreshBoardPro();syncBoardColorAvailability();}
function resizeBoard(){
 const css=boardViewport.ownerDocument.defaultView.getComputedStyle(boardViewport),w=boardViewport.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight),h=boardViewport.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom),size=boardSpace.fit(w,h);
 if(!size)return;
 canvas.style.width=size.width*boardZoom+"px";canvas.style.height=size.height*boardZoom+"px";
 boardScroll.style.width=size.width*boardZoom+"px";boardScroll.style.height=size.height*boardZoom+"px";
 const dpr=Math.max(1,Math.min(3,(boardViewport.ownerDocument.defaultView.devicePixelRatio||1)*boardZoom)),bw=Math.round(boardSpace.WIDTH*dpr),bh=Math.round(boardSpace.HEIGHT*dpr);
 if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
 drawBoard();
}
if(typeof ResizeObserver!=="undefined")new ResizeObserver(resizeBoard).observe(boardViewport);
window.addEventListener("resize",resizeBoard);
const pt=e=>boardSpace.point(canvas.getBoundingClientRect(),e.clientX,e.clientY);
const colorInput=$("[data-color]"),swatches=[...root.querySelectorAll("[data-board-color]")],boardHue=$("[data-board-hue]"),colorTools=$("[data-board-color-tools]");
function boardHexHue(hex){
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 if(!Number.isFinite(d)||d===0)return null;
 const h=max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4;
 return Math.round((h*60+360)%360)%360;
}
function boardHueHex(h){
 const hue=((Number(h)%360)+360)%360,s=.72,l=.48,a=s*Math.min(l,1-l);
 const channel=n=>{const k=(n+hue/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,"0");};
 return "#"+channel(0)+channel(8)+channel(4);
}
function boardUsesColor(t){return !["select","pan","erase"].includes(t);}
function syncBoardColor(){const hex=colorInput.value.toLowerCase();for(const b of swatches)b.setAttribute("aria-pressed",String(b.dataset.boardColor.toLowerCase()===hex));const h=boardHexHue(hex);if(h!==null)boardHue.value=String(h);boardHue.setAttribute("aria-valuetext",boardHue.value+" graus, "+hex);}
function applyBoardColor(hex){colorInput.value=hex;syncBoardColor();const prop=$('[data-board-prop="cor"]');if(boardTool==="select"&&prop)prop.value=colorInput.value;}
function syncBoardColorAvailability(){const disabled=!boardUsesColor(boardTool);if(colorTools.disabled!==disabled)colorTools.disabled=disabled;}
for(const b of swatches)b.addEventListener("click",()=>applyBoardColor(b.dataset.boardColor));
colorInput.addEventListener("input",()=>applyBoardColor(colorInput.value));colorInput.addEventListener("change",syncBoardColor);
boardHue.addEventListener("input",()=>{const h=boardHue.value;applyBoardColor(boardHueHex(h));boardHue.value=h;boardHue.setAttribute("aria-valuetext",h+" graus, "+colorInput.value);});syncBoardColor();
function cancelBoardStroke(){boardGesture=null;const id=boardPointer;boardPointer=null;drawStroke=null;if(id!==null&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);drawBoard();}
function appendBoardPoint(e){
 const p=pt(e);if(!p||!drawStroke)return;
 const points=drawStroke.pontos,last=points.at(-1);if(last&&last[0]===p[0]&&last[1]===p[1])return;
 if(points.length>=200)drawStroke.pontos=points.filter((_,i)=>i%2===0);
 drawStroke.pontos.push(p);
}
const toolInput=$("[data-board-tool]"),objectInput=$("[data-board-object]"),boardText=$("[data-board-text]"),inspector=$("[data-board-inspector]"),boardHelp=$("[data-board-help]");
const objects=()=> (state?.board||[]).filter(o=>o.id&&!Array.isArray(o.pontos));
const editable=o=>!!o&&(host||o.autor===uid);
const selected=()=>objects().find(o=>o.id===boardSelected);
function setBoardTool(t){
 boardInspectorOpen=t==="select"&&$("[data-board-panel]").clientWidth>=760;boardTool=t;toolInput.value=t;for(const b of root.querySelectorAll("[data-board-quick]"))b.setAttribute("aria-pressed",String(b.dataset.boardQuick===t));canvas.dataset.tool=t;canvas.style&&(canvas.style.cursor="");boardLink=null;boardSelected=null;boardMulti.clear();boardSelectedRevision=null;boardOptionsSignature="";
 boardHelp.textContent=t==="erase"?"Borracha: clique em uma forma, conexão ou traço inteiro. Somente o autor ou organizador pode apagar.":t==="pen"?"Caneta: desenhe livremente.":t==="pan"?"Arraste para navegar pelo quadro ampliado.":t==="select"?"Clique para selecionar; arraste os cantos para redimensionar. Delete exclui; Ctrl+C / Ctrl+V copia e cola.":t==="conector"?"Clique no bloco de origem e depois no de destino.":"Arraste no quadro para inserir a forma. Depois selecione o objeto para editar seu texto.";
 drawBoard();
}
function selectBoardObject(id){
 selectionSet(id?[id]:[]);
}
const boardProps=[...root.querySelectorAll("[data-board-prop]")];
function loadBoardProps(o){
 const defaults={cor:"#345fc9",corTexto:o?.cor||"#345fc9",preenchimento:"#ffffff",fonte:15,familiaFonte:"sans",fonteAuto:true,borda:2.5,alinhamento:"center",negrito:false,auto:true,largura:20,altura:15,rotacao:0};
 const values={...defaults,...o,largura:Number(((o?.w||.2)*100).toFixed(2)),altura:Number(((o?.h||.15)*100).toFixed(2))};
 for(const e of boardProps){const v=values[e.dataset.boardProp];if(e.type==="checkbox")e.checked=!!v;else e.value=String(v);}
}
function boardPayload(o){
 const d={...o,texto:boardText.value};
 for(const e of boardProps){const key=e.dataset.boardProp;d[key]=e.type==="checkbox"?e.checked:e.type==="number"?Number(e.value):e.value;}
 if(o.tipo==="imagem"){delete d.jpeg;d.rotacao=Number(d.rotacao);d.auto=false;d.w=Math.min(1,Math.max(.08,d.largura/100));d.h=Math.min(1,Math.max(.07,d.altura/100));d.x=Math.max(0,Math.min(d.x,1-d.w));d.y=Math.max(0,Math.min(d.y,1-d.h));}
 else if(boardSpace.isNode(o)){
  if(!d.auto){d.w=Math.min(1,Math.max(.025,d.largura===Number((o.w*100).toFixed(2))?o.w:d.largura/100));d.h=Math.min(1,Math.max(.035,d.altura===Number((o.h*100).toFixed(2))?o.h:d.altura/100));d.x=Math.max(0,Math.min(d.x,1-d.w));d.y=Math.max(0,Math.min(d.y,1-d.h));if(d.fonteAuto&&d.fonte===(o.fonte||15))d.fonte=boardSpace.scaleFont({...o,fonteAuto:d.fonteAuto},d.w,d.h);}
  else Object.assign(d,boardSpace.fitText(canvas.getContext("2d"),d));
 }
 delete d.largura;delete d.altura;if(o.tipo!=="imagem")delete d.rotacao;return d;
}
function refreshBoardInspector(){
 if(!inspector)return;
 inspector.hidden=boardTool!=="select"||!boardInspectorOpen;
 $("[data-board-inspector-toggle]").setAttribute("aria-expanded",String(!inspector.hidden));
 if(inspector.hidden)return;
 const all=objects(),signature=JSON.stringify(all.map(o=>[o.id,o.texto,o.tipo]));
 if(signature!==boardOptionsSignature){
  boardOptionsSignature=signature;objectInput.replaceChildren();
  const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Selecionar objeto";objectInput.append(placeholder);
  for(const o of all){const option=document.createElement("option");option.value=o.id;option.textContent=o.tipo+" · "+(o.texto||o.id.slice(0,6));objectInput.append(option);}
 }
 const o=selected();if(!o&&!boardMulti.has(boardSelected))boardSelected=null;
 const fields=$("[data-board-edit-fields]"),hint=$("[data-board-inspector-hint]");fields.hidden=!o;const message=o?(editable(o)?"Edite o objeto e aplique as alterações.":"Somente o autor ou organizador pode editar."):(boardMulti.size>1?"Seleção múltipla: use Organizar ou Alinhar.":"Selecione um objeto no quadro ou na lista.");if(hint.textContent!==message)hint.textContent=message;
 objectInput.value=boardSelected||"";
 const key=o?o.id+":"+o.rev:"";
 if(boardSelectedRevision!==key){boardSelectedRevision=key;boardText.value=o?.texto||"";if(o){colorInput.value=o.cor;syncBoardColor();}loadBoardProps(o);}
 for(const e of boardProps){const k=e.dataset.boardProp;e.disabled=!editable(o)||boardBusy||(o?.tipo==="imagem"&&!["largura","altura","rotacao"].includes(k))||(o?.tipo!=="imagem"&&k==="rotacao")||(o?.tipo==="conector"&&["auto","largura","altura","alinhamento","fonteAuto"].includes(k));}
 boardText.disabled=!editable(o)||boardBusy||o?.tipo==="imagem";$("[data-board-text-props]").hidden=o?.tipo==="imagem";$("[data-board-image-rotation]").hidden=o?.tipo!=="imagem";$("[data-board-save]").disabled=!editable(o)||boardBusy;$("[data-board-delete]").disabled=!editable(o)||boardBusy;
}
async function boardAct(action,data){
 if(boardBusy||!joined)return false;boardBusy=true;refreshBoardInspector();
 try{return await act(action,data);}finally{boardBusy=false;drawBoard();}
}
toolInput.addEventListener("change",()=>{cancelBoardStroke();boardGesture=null;setBoardTool(toolInput.value);});
for(const b of root.querySelectorAll("[data-board-quick]"))b.addEventListener("click",()=>{cancelBoardStroke();boardGesture=null;setBoardTool(b.dataset.boardQuick);});
let imageImportBusy=false;
const imageFile=$("[data-board-image-file]"),imageButton=$("[data-board-image-open]");
async function importBoardImage(file){
 if(!joined||boardBusy||imageImportBusy||$("[data-board-panel]").hidden)return;
 if(!file||!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>8*1024*1024){status("Use PNG, JPG ou WebP de até 8 MB.","error");return;}
 imageImportBusy=true;cancelBoardStroke();boardGesture=null;boardHelp.textContent="Preparando imagem…";imageButton.disabled=true;imageButton.setAttribute("aria-busy","true");const session=epoch;let bitmap;
 try{
  bitmap=await createImageBitmap(file);if(!bitmap.width||!bitmap.height)throw Error("Imagem inválida.");
  const ratio=bitmap.width/bitmap.height,src=canvas.ownerDocument.createElement("canvas");let size=Math.min(1,1280/Math.max(bitmap.width,bitmap.height)),jpeg="";
  for(let i=0;i<10;i++){
   src.width=Math.max(1,Math.round(bitmap.width*size));src.height=Math.max(1,Math.round(bitmap.height*size));const g=src.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,src.width,src.height);g.drawImage(bitmap,0,0,src.width,src.height);
   const blob=await new Promise(resolve=>src.toBlob(resolve,"image/jpeg",i%3===0?.86:i%3===1?.68:.5));if(!blob)throw Error("Falha ao codificar imagem.");const bytes=new Uint8Array(await blob.arrayBuffer());let binary="";for(let p=0;p<bytes.length;p+=8192)binary+=String.fromCharCode(...bytes.subarray(p,p+8192));jpeg=btoa(binary);
   if(jpeg.length&&jpeg.length<=48000)break;if(i%3===2)size*=.65;
  }
  if(!jpeg||jpeg.length>48000)throw Error("Não foi possível compactar a imagem.");
  if(!joined||epoch!==session||$("[data-board-panel]").hidden||boardBusy)return;
  const h=Math.min(.65,.65*boardSpace.WIDTH/(ratio*boardSpace.HEIGHT)),w=Math.min(.65,h*ratio*boardSpace.HEIGHT/boardSpace.WIDTH),bw=Math.max(.025,w),bh=Math.max(.035,h),before=new Set(objects().map(o=>o.id));
  if(await boardAct("fluxo_criar",{tipo:"imagem",jpeg,cor:"#345fc9",texto:"Imagem",auto:false,x:(1-bw)/2,y:(1-bh)/2,w:bw,h:bh})&&joined&&epoch===session){const o=objects().find(o=>o.tipo==="imagem"&&o.autor===uid&&!before.has(o.id));setBoardTool("select");selectBoardObject(o?.id||null);boardHelp.textContent="Imagem adicionada. Arraste os cantos para redimensionar ou o centro para mover.";canvas.focus();}
 }catch(e){if(joined&&epoch===session)status("Importação de imagem: "+e.message,"error");}
 finally{bitmap?.close();imageImportBusy=false;imageButton.disabled=false;imageButton.setAttribute("aria-busy","false");}
}
imageButton.addEventListener("click",()=>{if(joined&&!imageImportBusy)imageFile.click();});
imageFile.addEventListener("change",()=>{const file=imageFile.files?.[0];imageFile.value="";if(file)importBoardImage(file);});
let boardClipboard=null;
function boardShortcut(e){return joined&&!boardBusy&&!$("[data-board-panel]").hidden&&!e.defaultPrevented&&!!e.target?.closest?.("[data-board-panel]")&&!e.target.closest("input,textarea,select,[contenteditable],dialog,[data-board-inspector]");}
function clipboardSelection(){return boardSpace.copySelection(state?.board||[],[...boardMulti]);}
async function pasteBoardSelection(archive){
 if(!joined||boardBusy||!archive?.itens?.length)return;
 const session=epoch,before=new Set((state?.board||[]).map(o=>o.id));
 if(await boardAct("quadro_colar",{arquivo:boardSpace.offsetArchive(archive),boardVer:state.boardVer})&&joined&&epoch===session){setBoardTool("select");selectionSet((state?.board||[]).filter(o=>o.autor===uid&&!before.has(o.id)&&o.tipo!=="conector").map(o=>o.id));canvas.focus();boardHelp.textContent="Elementos colados no quadro.";}
}
async function deleteBoardSelection(){
 if(!joined||boardBusy||!boardMulti.size)return;
 const ids=new Set(expandBoardSelection([...boardMulti])),items=(state?.board||[]).filter(o=>ids.has(o.id));
 if(!items.length||items.some(o=>!editable(o))){status("Somente o autor ou organizador pode excluir a seleção.","error");return;}
 if(await boardAct("quadro_excluir_selecao",{boardVer:state.boardVer,itens:items.map(o=>({id:o.id,rev:o.rev}))})){selectionSet([]);canvas.focus();boardHelp.textContent="Seleção excluída. Use Desfazer para recuperar.";}
}
root.addEventListener("copy",e=>{if(!boardShortcut(e)||boardTool!=="select"||!boardMulti.size)return;const archive=clipboardSelection();if(!archive.itens.length||archive.itens.length>50||JSON.stringify(archive).length>256*1024){status("Selecione até 50 objetos; conectores precisam dos dois blocos.","error");return;}const marker="Zen Whiteboard / "+crypto.randomUUID();boardClipboard={archive,marker};e.clipboardData?.setData("text/plain",marker);e.preventDefault();boardHelp.textContent=archive.itens.length+" elemento(s) copiado(s). Use Ctrl+V.";});
root.addEventListener("paste",e=>{if(!boardShortcut(e))return;const file=[...(e.clipboardData?.files||[])].find(f=>["image/png","image/jpeg","image/webp"].includes(f.type));if(file){e.preventDefault();importBoardImage(file);return;}if(boardClipboard&&e.clipboardData?.getData("text/plain")===boardClipboard.marker){e.preventDefault();pasteBoardSelection(boardClipboard.archive);}});
root.addEventListener("keydown",e=>{if(!boardShortcut(e)||boardTool!=="select"||e.repeat||e.altKey)return;if(e.key==="Delete"&&!e.ctrlKey&&!e.metaKey&&boardMulti.size){e.preventDefault();deleteBoardSelection();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="d"&&boardMulti.size){e.preventDefault();const archive=clipboardSelection();if(archive.itens.length&&archive.itens.length<=50)pasteBoardSelection(archive);}});

boardViewport.addEventListener("dragover",e=>{if(joined&&!$("[data-board-panel]").hidden&&[...(e.dataTransfer?.items||[])].some(i=>i.kind==="file"&&["image/png","image/jpeg","image/webp"].includes(i.type)))e.preventDefault();});
boardViewport.addEventListener("drop",e=>{if(!joined||$("[data-board-panel]").hidden)return;const file=[...(e.dataTransfer?.files||[])].find(f=>["image/png","image/jpeg","image/webp"].includes(f.type));if(file){e.preventDefault();importBoardImage(file);}});
function closeBoardInspector(focus=false){boardInspectorOpen=false;refreshBoardInspector();if(focus)$("[data-board-inspector-toggle]").focus();}
$("[data-board-inspector-toggle]").onclick=()=>{if(boardTool!=="select"){cancelBoardStroke();setBoardTool("select");boardInspectorOpen=true;refreshBoardInspector();}else{boardInspectorOpen=!boardInspectorOpen;refreshBoardInspector();}if(boardInspectorOpen)objectInput.focus();};
$("[data-board-inspector-close]").onclick=()=>closeBoardInspector(true);
objectInput.addEventListener("change",()=>selectBoardObject(objectInput.value||null));
$("[data-board-save]").addEventListener("click",()=>{const o=selected();if(editable(o)){for(const e of boardProps)if(!e.disabled&&!e.checkValidity()){e.reportValidity();return;}boardAct("fluxo_editar",boardPayload(o));}});
$("[data-board-delete]").addEventListener("click",async()=>{const o=selected();if(editable(o)&&await boardAct("fluxo_excluir",{id:o.id,rev:o.rev}))selectBoardObject(null);});
canvas.onpointerdown=e=>{
 if(!joined||boardBusy||boardPointer!==null||e.button!==0||e.isPrimary===false)return;const p=pt(e);if(!p)return;e.preventDefault();canvas.focus({preventScroll:true});
 if(boardTool==="erase"){
  const o=boardSpace.eraseHit(state?.board||[],p);if(!o)return;
  if(!editable(o)){status("Apenas o autor ou organizador pode apagar.");return;}
  boardAct("quadro_apagar",{id:o.id,rev:o.rev,boardVer:state.boardVer});return;
 }
 if(boardTool==="conector"){
  const hit=boardSpace.hit(objects(),p);if(!hit)return;
  if(!boardLink){boardLink=hit.id;boardHelp.textContent="Agora selecione o bloco de destino.";drawBoard();return;}
  if(hit.id===boardLink){boardLink=null;boardHelp.textContent="Selecione o bloco de origem.";drawBoard();return;}
  const de=boardLink;boardLink=null;boardHelp.textContent="Selecione o próximo bloco de origem.";boardAct("fluxo_criar",{tipo:"conector",de,para:hit.id,cor:colorInput.value,texto:""});return;
 }
 if(boardTool==="pan"){
  boardGesture={pan:{x:e.clientX,y:e.clientY,left:boardViewport.scrollLeft,top:boardViewport.scrollTop}};
 }else if(boardTool==="select"){
  const current=selected(),handle=!e.shiftKey&&current&&boardSpace.isNode(current)&&!current.grupo&&editable(current)?boardSpace.resizeHit(current,p,canvas.getBoundingClientRect()):null;
  if(handle){boardGesture={start:p,resizeOriginal:{...current},resizeHandle:handle,resizePreview:{...current}};boardPointer=e.pointerId;canvas.setPointerCapture(e.pointerId);return;}
  const o=boardSpace.hit(objects(),p)||boardSpace.eraseHit(state?.board||[],p);
  if(!o){if(!e.shiftKey)selectionSet([]);boardGesture={start:p,marquee:[p,p],add:e.shiftKey?[...boardMulti]:[]};}
  else if(e.shiftKey){const ids=new Set(boardMulti),members=expandBoardSelection([o.id]),remove=ids.has(o.id);for(const id of members)remove?ids.delete(id):ids.add(id);selectionSet([...ids]);return;}
  else{
   if(!boardMulti.has(o.id))selectBoardObject(o.id);else selectionSet([...boardMulti]);
   const nodes=selectedNodes();if(!nodes.length||nodes.some(x=>!editable(x)))return;
   boardGesture={start:p,originalGroup:nodes.map(x=>({...x})),movingGroup:nodes.map(x=>({...x}))};
  }
 }else if(boardTool==="pen"){drawStroke={pontos:[p],cor:colorInput.value};}
 else{boardGesture={start:p,draft:{tipo:boardTool,...boardSpace.bounds(p,p),cor:colorInput.value,texto:"",...(boardTool==="postit"?{preenchimento:"#fff1b8",corTexto:"#18212e"}:{})}};}
 boardPointer=e.pointerId;canvas.setPointerCapture(e.pointerId);drawBoard();
};
function updateBoardGesture(e){
 const g=boardGesture;if(!g)return;
 if(g.pan){boardViewport.scrollLeft=g.pan.left+g.pan.x-e.clientX;boardViewport.scrollTop=g.pan.top+g.pan.y-e.clientY;return;}
 const p=pt(e);if(!p)return;
 if(g.resizeOriginal)g.resizePreview=boardSpace.resizeNode(g.resizeOriginal,g.resizeHandle,[p[0]-g.start[0],p[1]-g.start[1]],g.resizeOriginal.tipo==="imagem"||e.shiftKey);
 else if(g.draft)Object.assign(g.draft,boardSpace.bounds(g.start,p));
 else if(g.marquee)g.marquee=[g.start,p];
 else if(g.movingGroup)g.movingGroup=boardSpace.moveGroup(g.originalGroup,p[0]-g.start[0],p[1]-g.start[1],boardGrid);
}
canvas.onpointermove=e=>{
 if(e.pointerId!==boardPointer){if(boardTool==="select"&&boardPointer===null){const o=selected(),p=pt(e),h=p&&o&&boardSpace.isNode(o)&&!o.grupo&&editable(o)?boardSpace.resizeHit(o,p,canvas.getBoundingClientRect()):null;canvas.style.cursor=h?(h==="nw"||h==="se"?"nwse-resize":"nesw-resize"):"";}return;}e.preventDefault();
 if(boardGesture)updateBoardGesture(e);
 else if(drawStroke){const events=e.getCoalescedEvents?.()||[];for(const sample of events.length?events:[e])appendBoardPoint(sample);}
 drawBoard();
};
canvas.onpointerup=async e=>{
 if(e.pointerId!==boardPointer)return;
 if(boardGesture)updateBoardGesture(e);else if(drawStroke)appendBoardPoint(e);
 const d=drawStroke,g=boardGesture;drawStroke=null;boardGesture=null;boardPointer=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
 if(d){if(d.pontos.length===1)d.pontos.push([...d.pontos[0]]);await boardAct("desenhar",d);}
 else if(g?.draft){const before=new Set(objects().map(o=>o.id));if(await boardAct("fluxo_criar",g.draft)){const created=objects().filter(o=>o.autor===uid&&!before.has(o.id)).at(-1);setBoardTool("select");selectBoardObject(created?.id||null);if(boardInspectorOpen)boardText.focus();else canvas.focus();}}
 else if(g?.resizePreview){const {id,rev,x,y,w,h,cor,texto,fonte}=g.resizePreview,old=g.resizeOriginal;if([x,y,w,h].some((v,i)=>Math.abs(v-[old.x,old.y,old.w,old.h][i])>1e-8))await boardAct("fluxo_editar",{id,rev,x,y,w,h,cor,texto,auto:false,...(old.tipo!=="imagem"?{fonte}:{})});}
 else if(g?.marquee){selectionSet([...new Set([...g.add,...boardSpace.selectRect(objects(),...g.marquee).map(o=>o.id)])]);}
 else if(g?.movingGroup)await organizeBoard(g.movingGroup);
 drawBoard();
};
canvas.onpointercancel=e=>{if(e.pointerId===boardPointer){boardGesture=null;cancelBoardStroke();}};
canvas.onlostpointercapture=e=>{if(e.pointerId===boardPointer){boardGesture=null;cancelBoardStroke();}};
for(const b of root.querySelectorAll("[data-board-zoom]"))b.onclick=()=>{if(boardPointer!==null)return;const n=Number(b.dataset.boardZoom);boardZoom=n?Math.max(.5,Math.min(3,Math.round((boardZoom+n*.25)*100)/100)):1;$("[data-board-zoom-label]").textContent=Math.round(boardZoom*100)+"%";resizeBoard();if(n===0){boardViewport.scrollLeft=0;boardViewport.scrollTop=0;}};
$("[data-board-grid]").onchange=e=>{boardGrid=e.target.checked;drawBoard();};
$("[data-board-align]").onchange=async e=>{const mode=e.target.value;e.target.value="";if(!mode)return;const next=boardSpace.align(selectedNodes(),mode);if(!next.length){status("Não há espaço suficiente para distribuir os objetos.");return;}await organizeBoard(next);};
$("[data-board-structure]").onchange=async e=>{
 const op=e.target.value;e.target.value="";if(!op)return;
 const chosen=selectedNodes();if(!chosen.length||chosen.some(o=>!editable(o)))return;
 if(chosen.some(o=>o.grupo)&&expandBoardSelection(chosen.map(o=>o.id)).length!==chosen.length){selectionSet(chosen.map(o=>o.id));status("Seleção atualizada. Repita a ação.");return;}
 const before=new Set(objects().map(o=>o.id));
 if(await boardAct("fluxo_estrutura",{op,boardVer:state.boardVer,itens:chosen.map(o=>({id:o.id,rev:o.rev}))})){
   if(op==="duplicate")selectionSet(objects().filter(o=>boardSpace.isNode(o)&&o.autor===uid&&!before.has(o.id)).map(o=>o.id));else selectionSet(chosen.map(o=>o.id));
  status({group:"Blocos agrupados.",ungroup:"Blocos desagrupados.",front:"Seleção movida para frente.",back:"Seleção movida para trás.",duplicate:"Seleção duplicada."}[op]);
 }
};
$("[data-board-undo]").onclick=()=>boardHistory(true);$("[data-board-redo]").onclick=()=>boardHistory(false);
$("[data-board-model]").onchange=async e=>{const name=e.target.value;e.target.value="";if(!name)return;if((state?.board||[]).length&&!confirm("Inserir o modelo sobre o quadro atual? Os objetos existentes serão mantidos."))return;const itens=boardSpace.model(name);if(itens.length&&await boardAct("fluxo_modelo",{itens}))setBoardTool("select");};
$("[data-board-export]").onclick=async()=>{if(!joined)return;try{await readyBoardImages();const out=canvas.ownerDocument.createElement("canvas");out.width=2000;out.height=1100;renderBoard(out,false);out.toBlob(blob=>{if(blob)downloadBoard(blob,"png");},"image/png");}catch(e){status("Exportação: "+e.message,"error");}};
$("[data-board-export-svg]").onclick=()=>{if(!joined)return;try{const xml=boardSpace.toSVG(state?.board||[],ctx);downloadBoard(new Blob([xml],{type:"image/svg+xml;charset=utf-8"}),"svg");}catch(e){status("Exportação SVG: "+e.message);}};
$("[data-board-save-file]").onclick=()=>{if(!joined)return;const archive=boardSpace.toArchive(state?.board||[]);if(!archive.itens.length){status("O quadro está vazio.");return;}const json=JSON.stringify(archive);if(new Blob([json]).size>256*1024){status("Quadro acima do limite do arquivo editável. Exporte SVG ou PNG.");return;}downloadBoard(new Blob([json],{type:"application/json;charset=utf-8"}),"zenboard");};
const boardFile=$("[data-board-file]");
$("[data-board-open-file]")?.addEventListener("click",()=>{if(host&&joined&&!boardBusy)boardFile.click();});
boardFile?.addEventListener("change",async()=>{
 const file=boardFile.files?.[0];boardFile.value="";if(!file||!host||!joined)return;
 try{if(file.size>256*1024)throw Error("Arquivo acima de 256 KiB.");const arquivo=JSON.parse(await file.text());if(arquivo?.format!=="zen-whiteboard"||arquivo.version!==1||!Array.isArray(arquivo.itens)||!arquivo.itens.length||arquivo.itens.length>250)throw Error("Formato de quadro inválido.");
  if(!confirm("Importar "+arquivo.itens.length+" elementos? Os elementos atuais serão mantidos e os importados pertencerão ao organizador."))return;
  if(await boardAct("quadro_importar",{arquivo,boardVer:state.boardVer}))setBoardTool("select");
 }catch(e){status("Importação: "+e.message);}
});

const boardLibrary=$("[data-board-library]");
let libraryBusy=false,libraryGeneration=0;
async function refreshBoardLibrary(){
 if(!boardLibrary||!joined||!host)return;
 const gen=++libraryGeneration,session=epoch,list=$("[data-board-library-list]"),hint=$("[data-board-library-status]");
 const skeleton=$("[data-board-library-skeleton]");list.setAttribute("aria-busy","true");if(skeleton)skeleton.hidden=false;hint.textContent="Carregando biblioteca…";
 try{
  const data=await request("quadro_bib_listar");if(gen!==libraryGeneration||session!==epoch||!joined||!boardLibrary.open)return;
  const scope=$("[data-board-library-scope]");scope.querySelector('option[value="setor"]').disabled=!data.setor;if(!data.setor)scope.value="privado";
  list.replaceChildren();const doc=list.ownerDocument;
  hint.textContent=data.registros.filter(x=>x.proprio).length+"/"+data.limite+" quadros próprios · "+(data.setor?"Setor: "+data.setor:"Sem setor cadastrado");
  if(!data.registros.length){const p=doc.createElement("p");p.textContent="Nenhum quadro disponível.";list.append(p);}
  for(const item of data.registros){
   const row=doc.createElement("div"),body=doc.createElement("div"),title=doc.createElement("strong"),meta=doc.createElement("small"),actions=doc.createElement("div");row.className="board-library-row";actions.className="board-library-actions";
   title.textContent=item.titulo;meta.textContent=(item.proprio?"Meu quadro":"Compartilhado")+" · "+(item.porSetor||item.proprio&&item.setor?"Setor "+item.setor:item.individual?"Compartilhado comigo":"Sem setor")+" · "+item.objetos+" elementos";body.append(title,meta);
   const button=(label,fn)=>{const b=doc.createElement("button");b.type="button";b.className="btn tiny";b.textContent=label;b.onclick=fn;actions.append(b);};
   button("Importar cópia",async()=>{if(!confirm("Importar uma cópia de "+item.titulo+" para todos os participantes atuais e futuros desta reunião, inclusive convidados externos autorizados?"))return;
    if(libraryBusy||boardBusy||!joined)return;libraryBusy=true;try{if(await boardAct("quadro_bib_abrir",{id:item.id,boardVer:state.boardVer,confirmar:true})){boardLibrary.close();setBoardTool("select");}}finally{libraryBusy=false;}
   });
   if(item.proprio){
    button("Retirar setor",()=>changeBoardLibrary("quadro_bib_acesso",{id:item.id,acesso:"privado"}));
    if(data.setor)button("Compartilhar no setor",()=>{if(confirm("Usuários autorizados do setor poderão importar uma cópia. Compartilhar?"))changeBoardLibrary("quadro_bib_acesso",{id:item.id,acesso:"setor"});});
    button("Excluir",()=>{if(confirm("Excluir esta cópia salva? Quadros já importados não serão alterados."))changeBoardLibrary("quadro_bib_excluir",{id:item.id});});
   }
   row.append(body,actions);list.append(row);
  }
 }catch(e){if(gen===libraryGeneration&&session===epoch)hint.textContent=e.message||"Não foi possível carregar a biblioteca.";}finally{if(gen===libraryGeneration&&session===epoch){list.setAttribute("aria-busy","false");if(skeleton)skeleton.hidden=true;}}
}
async function changeBoardLibrary(action,data){
 if(!joined||!host||libraryBusy)return;libraryBusy=true;const session=epoch;
 try{await request(action,data);if(joined&&session===epoch)await refreshBoardLibrary();}
 catch(e){if(session===epoch)$("[data-board-library-status]").textContent=e.message;}
 finally{if(session===epoch)libraryBusy=false;}
}
$("[data-board-library-open]")?.addEventListener("click",()=>{if(!joined||!host)return;const menu=$(".whiteboard-more");if(menu)menu.open=false;boardLibrary.showModal();refreshBoardLibrary();});
boardLibrary?.addEventListener("close",()=>{if(joined&&!$("[data-board-panel]").hidden)$(".whiteboard-more>summary")?.focus();});
$("[data-board-library-close]")?.addEventListener("click",()=>boardLibrary.close());
$("[data-board-library-save]")?.addEventListener("click",async()=>{
 if(!joined||!host||boardBusy||libraryBusy)return;
 const title=$("[data-board-library-title]"),access=$("[data-board-library-scope]").value;
 if(!title.reportValidity())return;
 if(!confirm("Salvar uma cópia do quadro atual, incluindo as contribuições dos participantes?"+(access==="setor"?" Usuários do seu setor poderão reutilizá-la.":" Somente você terá acesso pela biblioteca.")))return;
 await changeBoardLibrary("quadro_bib_salvar",{titulo:title.value,acesso:access,boardVer:state.boardVer});
});
function downloadBoard(blob,extension){const url=URL.createObjectURL(blob),a=canvas.ownerDocument.createElement("a");a.href=url;a.download="zen-whiteboard-"+Date.now()+"."+extension;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$("[data-board-export-pdf]")?.addEventListener("click",async()=>{if(!host||!joined||!window.ZenMeetExport)return;try{await readyBoardImages();const out=canvas.ownerDocument.createElement("canvas");out.width=2000;out.height=1100;renderBoard(out,false);const writer=window.ZenMeetExport.pdfWriter(1);await writer.page(out);downloadBoard(await writer.finish(),"pdf");}catch(e){status("Exportação do quadro: "+e.message);}});
async function recordStart(){
 if(typeof MediaRecorder==="undefined"||!HTMLCanvasElement.prototype.captureStream)throw Error("Gravação não suportada neste navegador.");
 const c=document.createElement("canvas");c.width=1280;c.height=720;const g=c.getContext("2d"),ac=new AudioContext();await ac.resume();const dest=ac.createMediaStreamDestination(),nodes=new Map();
 let frame=0,closed=false,parts=[],bytes=0,lastFrame=-Infinity;
 function tick(now=performance.now()){
  if(closed)return;frame=requestAnimationFrame(tick);if(!core.frameDue(lastFrame,now,20))return;lastFrame=now;g.fillStyle="#14161c";g.fillRect(0,0,1280,720);const all=[...tiles.entries()].filter(([,t])=>!t.box.hidden),cols=all.length>4?3:all.length>1?2:1,rows=Math.ceil(all.length/cols)||1,w=1280/cols,h=720/rows;
  all.forEach(([id,t],i)=>{const x=i%cols*w,y=Math.floor(i/cols)*h;g.fillStyle="#292d36";g.fillRect(x+4,y+4,w-8,h-8);if(t.v.readyState>=2&&t.v.videoWidth){const scale=Math.min((w-8)/t.v.videoWidth,(h-8)/t.v.videoHeight),vw=t.v.videoWidth*scale,vh=t.v.videoHeight*scale;g.drawImage(t.v,x+(w-vw)/2,y+(h-vh)/2,vw,vh);}g.fillStyle="#ffffff";g.font="20px sans-serif";g.fillText(t.span.textContent,x+12,y+h-16,w-24);});
  const tracks=[selectedAudio(),...(sfu?[...tiles.entries()].filter(([id])=>id!==uid).flatMap(([,t])=>t.v.srcObject?.getAudioTracks()||[]):[...peers.values()].flatMap(p=>p.stream.getAudioTracks()))].filter(t=>t&&t.readyState==="live");
  for(const [id,n] of nodes)if(!tracks.some(t=>t.id===id)){n.disconnect();nodes.delete(id);}
  for(const t of tracks)if(!nodes.has(t.id)){const n=ac.createMediaStreamSource(new MediaStream([t]));n.connect(dest);nodes.set(t.id,n);}
 }
 tick();const stream=c.captureStream(20);stream.addTrack(dest.stream.getAudioTracks()[0]);
 const stop=()=>{if(closed)return;closed=true;cancelAnimationFrame(frame);stream.getTracks().forEach(t=>t.stop());ac.close().catch(()=>{});};recordCleanup=stop;
 try{recorder=new MediaRecorder(stream);}catch(e){stop();throw e;}
 recorder.ondataavailable=e=>{if(e.data.size){parts.push(e.data);bytes+=e.data.size;}if(bytes>150*1024*1024&&recorder?.state==="recording"){recorder.stop();act("rec_parar");status("Limite local de gravação atingido.");}};
 recorder.onstop=()=>{stop();const blob=new Blob(parts,{type:recorder?.mimeType||"video/webm"});const a=document.createElement("a");a.className="btn primary";a.href=URL.createObjectURL(blob);a.download="zen-reuniao-"+Date.now()+(blob.type.includes("mp4")?".mp4":".webm");a.textContent="Baixar gravação ("+Math.round(blob.size/1024)+" KB)";$("[data-download]").append(a);recorder=null;recordCleanup=null;};
 recorder.onerror=()=>{if(recorder?.state==="recording")recorder.stop();else stop();act("rec_parar");status("Falha na gravação.");};
 recorder.start(1000);
}
function moveHeaderActions(live){const header=$(".meet-top"),menu=$("[data-live-header-actions]");for(const el of [$("[data-float]"),$("[data-meet-back]")])if(el)(live?menu:header).append(el);root.classList.toggle("meet-live-clean",live);}
function cleanup(){boardFocus=false;boardShareSeen=-1;boardAutoOpened=false;boardPreviousPanel=null;boardShareBusy=false;if(state)delete state.boardShare;boardClipboard=null;boardImages.clear();progresso("");const deckSkeleton=$("[data-deck-skeleton]");if(deckSkeleton)deckSkeleton.hidden=true;$("[data-deck-list]")?.setAttribute("aria-busy","false");pollLatency=null;if(fitFrame!==null){cancelAnimationFrame(fitFrame);fitFrame=null;}cancelPrivateGoogle();deckListGeneration++;if(deckOperation){deckOperation.cancel=true;deckOperation=null;apresentacaoOcupada=false;}if($("[data-deck-cancel]"))$("[data-deck-cancel]").hidden=true;libraryGeneration++;libraryBusy=false;const boardSkeleton=$("[data-board-library-skeleton]");if(boardSkeleton)boardSkeleton.hidden=true;$("[data-board-library-list]")?.setAttribute("aria-busy","false");if(boardLibrary?.open)boardLibrary.close();if(demandRendering){demandRendering=null;apresentacaoOcupada=false;}detachScreenMarks();screenTrack=null;screenCapture=null;screenBusy=false;presenterStarted=presenterPageStarted=0;presenterKey=presenterPageKey="";resetBoardView();ownHandPosition([]);handMark($("[data-chat-hands]"),0,true);reconnectNotice("");failures=0;nextPollAt=0;individualVolume.clear();speakerHistory=null;moveHeaderActions(false);$("[data-rec-dock]").textContent="";cancelBoardStroke();boardSelected=null;boardLink=null;boardSelectedRevision=null;boardOptionsSignature="";boardVer=-1;fecharImportacao();for(const d of root.querySelectorAll(".meet-more-menu,.presenter-annotation-disclosure"))d.open=false;for(const p of ["[data-people-panel]","[data-device-panel]","[data-room-chat]","[data-present-library]","[data-present-notes]"]){const e=$(p);if(e)e.hidden=true;}liberarVideo();const dialog=$("[data-present-preview]");if(dialog?.open)dialog.close();$("[data-present-preview-img]")?.removeAttribute("src");permissionSignature="";browseSignature="";deviceEpoch++;restaurarJanela();annotations.update(null);docIdentity=null;state=null;peopleSignature="";lastChat="";lastSeenChat="";chatVisible=false;syncPresenterPanels();root.classList.remove("meet-chat-expanded","meet-side-expanded");for(const a of ["people","devices"])btn(a)?.setAttribute("aria-expanded","false");$("[data-room-chat-open]").hidden=true;$("[data-room-chat-messages]").replaceChildren();$("[data-chat-empty]").hidden=false;if($("[data-chat-badge]"))$("[data-chat-badge]").hidden=true;if(btn("chat")){btn("chat").setAttribute("aria-expanded","false");btn("chat").setAttribute("aria-pressed","false");}for(const doc of bibliotecaLocal.splice(0))Promise.resolve(doc.dispose?.()).catch(()=>{});notasPrivadas.clear();notesKey="";previewGeneration++;arquivoApresentado=null;ultimaPagina=null;joined=false;epoch++;clearInterval(loop);clearInterval(clockTimer);clearInterval(networkTimer);if($("[data-live-capacity]"))$("[data-live-capacity]").textContent=root.dataset.capacity+" vagas";if($("[data-network]"))$("[data-network]").hidden=true;if($("[data-network-alert]"))$("[data-network-alert]").hidden=true;pinned=null;activeSpeaker=null;lastCallState="";boardImages.clear();const oldRoom=room;room=null;oldRoom?.disconnect().catch(()=>{});publicados.clear();page=0;if(recorder?.state==="recording")recorder.stop();else recordCleanup?.();stopMic();stopCamera();share?.getTracks().forEach(t=>t.stop());share=null;for(const id of [...tiles.keys()])if(id!==uid)destroyPeer(id);tiles.get(uid)?.box.remove();tiles.delete(uid);if($("[data-join]"))$("[data-join]").disabled=false;$("[data-live]").hidden=true;$("[data-prejoin]").hidden=false;label("cam","Ativar câmera",false);label("share","Compartilhar tela",false);instance="";startMeter();}
$("[data-join]").onclick=async()=>{if(busy||joined||preBusy||outputTestBusy||settingsBusy)return;busy=true;const joinButton=$("[data-join]"),joinLabel=joinButton.textContent;joinButton.disabled=true;joinButton.setAttribute("aria-busy","true");joinButton.textContent="Conectando…";status("Conectando à reunião…");try{const s=await request("entrar");instance=s.instancia;joined=true;clearInterval(meterTimer);$("[data-pre-meter]").value=0;lastPollOK=Date.now();failures=0;nextPollAt=0;reconnectNotice("");moveHeaderActions(true);chatVisible=!particular;epoch++;mutedSeq=0;boardVer=-1; $("[data-prejoin]").hidden=true;$("[data-live]").hidden=false;updatePrePreview();joinedAt=Date.now();clearInterval(clockTimer);clockTimer=setInterval(()=>{const secs=Math.floor((Date.now()-joinedAt)/1000),m=Math.floor(secs/60),s=secs%60; $("[data-clock]").textContent=String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");updatePresenterClock();},1000);localPreview();if(sfu)await connectSfu(s.credenciais);await apply(s,true);await syncTracks();loop=setInterval(()=>poll(),sfu?1500:1000);if(!sfu&&$("[data-network]")){$("[data-network]").hidden=false;clearInterval(networkTimer);networkTimer=setInterval(()=>networkStats().catch(()=>{}),1500);networkStats().catch(()=>{});}status(particular?(s.chamada==="aceita"?"Chamada em andamento":"Chamando… aguardando o outro participante."):"");await devices().catch(()=>{});if(root.ownerDocument.defaultView.innerWidth<1000&&!$("[data-room-chat]").hidden)$("[data-room-chat-close]").focus();else btn("mic")?.focus();}catch(e){status(e.message,"error");if(joined)await request("sair").catch(()=>{});cleanup();joinButton.focus();}finally{busy=false;joinButton.setAttribute("aria-busy","false");joinButton.textContent=joinLabel;}};
if($("[data-copy]"))$("[data-copy]").onclick=async()=>{try{await navigator.clipboard.writeText(location.href);status("Link copiado. Apenas os convidados têm acesso.","success");}catch{status("Copie o endereço da barra do navegador.");}};
function drawerTrigger(a){const trigger=btn(a);return trigger?.closest("details:not([open])")?.querySelector("summary")||trigger;}
function closeSidePanel(panel,focus=true){const action=panel.hasAttribute("data-people-panel")?"people":"devices";panel.hidden=true;label(action,action==="people"?"Pessoas":"Configurações",false);presentationLayout();if(focus)drawerTrigger(action)?.focus();}
// Non-modal drawers: on narrow screens, keyboard focus leaving the overlay restores the stage.
root.addEventListener("focusin",e=>{if(!joined||root.ownerDocument.defaultView.innerWidth>=1000)return;const side=[$("[data-people-panel]"),$("[data-device-panel]")].find(p=>!p.hidden);if(side&&!side.contains(e.target)&&!e.target.closest?.("[data-action=people],[data-action=devices]"))closeSidePanel(side,false);const chat=$("[data-room-chat]");if(!chat.hidden&&!chat.contains(e.target)&&!e.target.closest?.("[data-action=chat],[data-room-chat-open]"))setChatOpen(false,false);});
function openPanel(a,{focus=true}={}){
 const key={people:"[data-people-panel]",devices:"[data-device-panel]",board:"[data-board-panel]",slides:"[data-slides-panel]"}[a];const target=key&&$(key),open=!!target&&target.hidden;if(focus&&(a==="board"||a==="slides"||a===null)){boardAutoOpened=false;boardPreviousPanel=null;}
 for(const k of ["people","devices","board","slides"]){const sel={people:"[data-people-panel]",devices:"[data-device-panel]",board:"[data-board-panel]",slides:"[data-slides-panel]"}[k];if((k==="slides"||k==="board")&&(a==="people"||a==="devices"))continue;if(!focus&&(k==="people"||k==="devices"))continue;$(sel).hidden=!(k===a&&open);if(btn(k))btn(k).setAttribute("aria-pressed",String(k===a&&open));}
  $("[data-videos]").hidden=false;presentationLayout();if(a==="people"&&open){selectPeopleTab("present");const filter=$("[data-people-filter]");if(filter){filter.value="all";if(state)renderPeople(state);}}if(a==="board"&&open){requestAnimationFrame(resizeBoard);if(focus)focusBoardTool();}else if(boardPointer!==null)cancelBoardStroke();if(a==="slides"&&open)scheduleFit();
 if(a==="people"||a==="devices"){if(open)target.querySelector("[data-close-panel]")?.focus();else drawerTrigger(a)?.focus();}
}
root.querySelectorAll("[data-close-panel]").forEach(b=>b.onclick=()=>{const panel=b.closest("[data-people-panel],[data-device-panel]");if(panel)closeSidePanel(panel);else openPanel(null);});
for(const trigger of root.querySelectorAll("[data-chat-hands]"))trigger.addEventListener("click",()=>{if($("[data-people-panel]").hidden)openPanel("people");selectPeopleTab("present");if($("[data-people-search]"))$("[data-people-search]").value="";const filter=$("[data-people-filter]");if(filter){filter.value="hand";if(state)renderPeople(state);}});
 $("[data-next-speaker]")?.addEventListener("click",()=>act("proximo_orador",{}));
$("[data-clear-speaker]")?.addEventListener("click",()=>act("orador",{id:null}));

$("[data-decline]")?.addEventListener("click",async()=>{try{await fetch("/chat/reunioes/recusar/",{method:"POST",headers:{"X-CSRF-Token":csrf},body:new URLSearchParams({sala:root.dataset.meet})});}finally{location.assign("/chat/");}});
label("mic","Ativar microfone",false);label("cam","Ativar câmera",false);label("share","Compartilhar tela",false);
function sincronizarTemaJanela(){
 if(!pipWindow||pipWindow.closed)return;
 const origem=document.documentElement,destino=pipWindow.document.documentElement;
 for(const attr of ["data-tema","data-tema-escolha"]){const value=origem.getAttribute(attr);if(value!==null)destino.setAttribute(attr,value);}
 for(const b of root.querySelectorAll("[data-tema-botao]"))b.setAttribute("aria-pressed",String(b.dataset.temaBotao===origem.getAttribute("data-tema-escolha")));
}
const observadorTema=new MutationObserver(sincronizarTemaJanela);
observadorTema.observe(document.documentElement,{attributes:true,attributeFilter:["data-tema","data-tema-escolha"]});
function restaurarJanela(){
 if(!pipWindow)return;
 const w=pipWindow;pipWindow=null;
 if(pipAnchor?.isConnected)pipAnchor.replaceWith(root);
 else document.body.append(root);
 pipAnchor=null;root.classList.remove("meet-floating");if(!w.closed)w.close();presentationLayout();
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
   sincronizarTemaJanela();
   w.document.body.className=document.body.className;
   root.classList.add("meet-floating");openPanel(null);
   w.document.body.append(root);
   sincronizarTemaJanela();
   w.document.addEventListener("click",e=>{const b=e.target?.closest?.("[data-tema-botao]");if(b)window.ZenTema?.escolher(b.dataset.temaBotao);});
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

function progresso(t,kind="info"){const p=$("[data-present-progress]"),feedback=$("[data-present-feedback]");if(p)p.textContent=t;if(feedback){feedback.dataset.kind=kind;feedback.hidden=!t;feedback.textContent=t;}}
async function apresentarPagina(doc,indice){
 if(!joined||!doc||indice<0||indice>=doc.total)throw Error("Apresentação indisponível.");
 if(state?.presenterControl?.uid!==uid)throw Error("Retome o controle da apresentação.");
 if(videoPresentation)await stopShare();
 progresso("Renderizando página "+(indice+1)+"…");const c=await doc.render(indice),jpeg=await window.ZenMeetImport.jpeg(c);
 if(!joined)throw Error("A reunião foi encerrada.");
 const s=await request("apresentar_pagina",{nome:doc.nome,indice,total:doc.total,jpeg,documento:doc.documento});doc.indice=indice;arquivoApresentado=doc;
 await apply(s);atualizarBiblioteca();progresso("Página "+(indice+1)+" de "+doc.total+" sincronizada.");
}

let deckOperation=null,deckListGeneration=0;
async function navigateSavedDeck(i){
 const a=state?.apresentacao,control=state?.presenterControl;
 if(!joined||!a?.bibliotecaSalva||control?.uid!==uid||!Number.isInteger(i)||i<0||i>=a.total||i===a.indice)return;
 await act("presenter_pagina_cache",{versao:control.versao,documento:a.documento,pagina:a.id,indice:i});
}
async function refreshDecks(){
 const list=$("[data-deck-list]"),hint=$("[data-deck-status]");if(!list||!joined||!host)return;
 const gen=++deckListGeneration,session=epoch,skeleton=$("[data-deck-skeleton]");list.setAttribute("aria-busy","true");if(skeleton)skeleton.hidden=false;hint.textContent="Carregando apresentações salvas…";
 try{const data=await request("deck_listar");if(!joined||epoch!==session||gen!==deckListGeneration)return;
  const scope=$("[data-deck-scope]");scope.querySelector('option[value="setor"]').disabled=!data.setor;if(!data.setor)scope.value="privado";
  list.replaceChildren();hint.textContent=data.registros.filter(x=>x.proprio).length+"/"+data.limite+" apresentações próprias";
  for(const item of data.registros){
   const doc=list.ownerDocument,row=doc.createElement("div"),title=doc.createElement("strong"),meta=doc.createElement("small"),actions=doc.createElement("div");row.className="deck-row";title.textContent=item.titulo;meta.textContent=item.paginas+" páginas · "+(item.porSetor||item.proprio&&item.setor?"Setor "+item.setor:item.individual?"Compartilhada comigo":"Sem setor");actions.className="deck-row-actions";
   const button=(label,fn)=>{const b=doc.createElement("button");b.type="button";b.className="btn tiny";b.textContent=label;b.onclick=fn;actions.append(b);};
   button("Apresentar",()=>{if(!confirm("Apresentar esta cópia para toda a reunião, inclusive convidados autorizados?"))return;changeDeck("deck_abrir",{id:item.id,confirmar:true,versao:state.presenterControl.versao});});
   if(item.proprio){button("Retirar setor",()=>changeDeck("deck_acesso",{id:item.id,acesso:"privado"}));if(data.setor)button("Meu setor",()=>{if(confirm("Compartilhar esta cópia com seu setor?"))changeDeck("deck_acesso",{id:item.id,acesso:"setor"});});button("Excluir",()=>{if(confirm("Excluir a cópia armazenada? Apresentações já abertas não serão alteradas."))changeDeck("deck_excluir",{id:item.id});});}
   row.append(title,meta,actions);list.append(row);
  }
  if(!data.registros.length){const p=list.ownerDocument.createElement("p");p.textContent="Nenhuma apresentação salva.";list.append(p);}
 }catch(e){if(gen===deckListGeneration&&epoch===session)hint.textContent=e.message||"Não foi possível carregar. Use Atualizar para tentar novamente.";}finally{if(gen===deckListGeneration&&epoch===session){list.setAttribute("aria-busy","false");if(skeleton)skeleton.hidden=true;}}
}
async function changeDeck(acao,d){
 if(!joined||!host||deckOperation||apresentacaoOcupada)return;
 const op={epoch};deckOperation=op;
 try{const s=await request(acao,d);if(!joined||epoch!==op.epoch)return;
  if(acao==="deck_abrir"){arquivoApresentado=null;await apply(s);atualizarBiblioteca();setPresenterPanel(null);}
  await refreshDecks();
 }catch(e){if(epoch===op.epoch)$("[data-deck-status]").textContent=e.message;}
 finally{if(deckOperation===op)deckOperation=null;}
}
async function saveDeck(doc){
 if(!host||!joined||deckOperation||apresentacaoOcupada||doc.total>30)return;
 const acesso=$("[data-deck-scope]").value,titulo=doc.nome.slice(0,100),hint=$("[data-deck-status]");
 if(!confirm("Salvar as páginas rasterizadas de "+titulo+"? "+(acesso==="setor"?"Seu setor poderá apresentá-las.":"A cópia será privada.")+" O arquivo original e as anotações não serão incluídos."))return;
 const op={epoch,id:null,cancel:false};deckOperation=op;apresentacaoOcupada=true;previewGeneration++;
 const cancel=$("[data-deck-cancel]");cancel.hidden=false;
 const active=()=>joined&&epoch===op.epoch&&deckOperation===op&&!op.cancel;
 try{
  const draft=await request("deck_iniciar",{titulo,total:doc.total,acesso});op.id=draft.id;
  for(let i=0;i<doc.total;i++){if(!active())throw Error("Cópia cancelada.");hint.textContent="Salvando página "+(i+1)+"/"+doc.total+"…";const canvas=await doc.render(i),jpeg=await window.ZenMeetImport.jpeg(canvas);if(!active())throw Error("Cópia cancelada.");await request("deck_pagina",{id:op.id,indice:i,jpeg});}
  if(!active())throw Error("Cópia cancelada.");cancel.hidden=true;await request("deck_concluir",{id:op.id});op.id=null;if(active())await refreshDecks();
 }catch(e){if(op.id&&joined&&epoch===op.epoch)await request("deck_cancelar",{id:op.id}).catch(()=>{});if(epoch===op.epoch)hint.textContent=e.message;}
 finally{if(deckOperation===op){deckOperation=null;apresentacaoOcupada=false;cancel.hidden=true;}}
}
$("[data-deck-refresh]")?.addEventListener("click",()=>refreshDecks());
$("[data-deck-cancel]")?.addEventListener("click",()=>{if(deckOperation)deckOperation.cancel=true;});
function atualizarBiblioteca(){
 const list=$("[data-present-library-list]");if(!list)return;
 list.replaceChildren();$("[data-local-library-empty]").hidden=bibliotecaLocal.length>0;
 for(const doc of bibliotecaLocal){
   const row=document.createElement("div"),b=document.createElement("button"),small=document.createElement("small");
   row.className="presenter-file-row";b.type="button";b.className="btn";b.textContent=doc.nome;b.setAttribute("aria-pressed",String(doc===arquivoApresentado));b.onclick=()=>escolherPagina(doc,doc.indice||0);
   small.textContent=doc.total+" páginas"+(doc.previaOffice?" · prévia Office":"")+(doc===arquivoApresentado?" · atual":"");row.append(b,small);const save=document.createElement("button");save.type="button";save.className="btn tiny";save.textContent="Salvar cópia";save.disabled=doc.total>30;save.title=doc.total>30?"Limite de 30 páginas":"Salvar versão rasterizada na biblioteca corporativa";save.onclick=()=>saveDeck(doc);row.append(save);list.append(row);
 }
 const doc=state?.apresentacao?arquivoApresentado:null;$("[data-present-thumbs-empty]").hidden=!!doc;if(!doc){$("[data-present-next-empty]").hidden=false;$("[data-present-next-empty]").textContent=state?.apresentacao?.bibliotecaSalva?"Prévia local indisponível para cópias salvas.":"Nenhuma próxima página disponível.";$("[data-present-thumbs]").replaceChildren();$("[data-present-next]").hidden=true;const key=state?.slides?.length?"text:"+JSON.stringify(state.slides)+":"+state.slide:"";if(notesKey!==key){notesKey=key;$("[data-present-note]").value=notasPrivadas.get(key)||"";}updatePresenterClock();return;}
 const jump=$("[data-present-jump]");jump.max=doc.total;jump.value=(doc.indice||0)+1;
 const note=$("[data-present-note]"),key=doc.documento+":"+(doc.indice||0);
 if(notesKey!==key){notesKey=key;note.value=notasPrivadas.get(key)||"";}
 const gen=++previewGeneration,thumbs=$("[data-present-thumbs]"),next=$("[data-present-next]");
 if(!$("[data-present-library]").hidden){
   thumbs.replaceChildren();const from=Math.max(0,Math.min((doc.indice||0)-2,doc.total-5));
   for(let i=from;i<Math.min(doc.total,from+5);i++){
     const b=document.createElement("button"),img=document.createElement("img"),label=document.createElement("span");
     b.type="button";b.className="presenter-thumb";b.setAttribute("aria-busy","true");b.setAttribute("aria-pressed",String(i===(doc.indice||0)));label.textContent="Página "+(i+1);img.alt="";img.hidden=true;b.append(img,label);thumbs.append(b);b.onclick=()=>escolherPagina(doc,i);
     // Renderização serial, evitando múltiplos canvases PDF simultâneos.
     b.dataset.indice=String(i);
   }
 }
 next.hidden=true;const nextEmpty=$("[data-present-next-empty]");nextEmpty.hidden=false;nextEmpty.textContent=(doc.indice||0)+1<doc.total?"Preparando próxima página…":"Você está na última página.";
 if($("[data-present-library]").hidden&&$("[data-present-notes]").hidden)return;
 (async()=>{
   if(!$("[data-present-library]").hidden)for(const b of thumbs.children){
     if(gen!==previewGeneration||!joined)return;
     const cc=await doc.render(Number(b.dataset.indice));if(gen!==previewGeneration)return;
     const t=document.createElement("canvas");t.width=160;t.height=Math.max(1,Math.round(cc.height*160/cc.width));t.getContext("2d").drawImage(cc,0,0,t.width,t.height);const img=b.querySelector("img");img.src=t.toDataURL("image/jpeg",.75);img.hidden=false;b.setAttribute("aria-busy","false");
   }
   if(!$("[data-present-notes]").hidden&&(doc.indice||0)+1<doc.total){const cc=await doc.render((doc.indice||0)+1);if(gen!==previewGeneration)return;const t=document.createElement("canvas");t.width=320;t.height=Math.max(1,Math.round(cc.height*320/cc.width));t.getContext("2d").drawImage(cc,0,0,t.width,t.height);next.src=t.toDataURL("image/jpeg",.8);next.hidden=false;nextEmpty.hidden=true;}
 })().catch(()=>{if(gen!==previewGeneration)return;for(const b of thumbs.children)b.setAttribute("aria-busy","false");nextEmpty.textContent="Prévia indisponível. Você pode continuar apresentando.";});
}
async function escolherPagina(doc,i){
 if(apresentacaoOcupada||!joined||!doc||!Number.isInteger(i)||i<0||i>=doc.total)return;
 apresentacaoOcupada=true;previewGeneration++;
 try{await apresentarPagina(doc,i);}catch(e){status(e.message);progresso(e.message);}finally{apresentacaoOcupada=false;}
}
async function importarArquivo(file,apresentar=true){
 if(!host||particular||!joined||apresentacaoOcupada)return;
 if(bibliotecaLocal.length>=8){status("Limite de oito arquivos na biblioteca local.");return;}
 apresentacaoOcupada=true;let doc=null;
 try{
   progresso("Importando "+file.name+"…");if(!window.ZenMeetImport)throw Error("Importador indisponível.");
   doc=await window.ZenMeetImport.carregar(file);if(!joined){await doc.dispose?.();return;}
   if(doc.previaOffice&&!confirm("Este arquivo Office será exibido como prévia local aproximada. Confira a formatação e o conteúdo visível; para fidelidade maior, exporte para PDF no Office ou LibreOffice. Continuar?")){await doc.dispose?.();doc=null;progresso("Importação cancelada.");return;}
   doc.documento=crypto.randomUUID();doc.indice=0;bibliotecaLocal.push(doc);
   if(apresentar||!arquivoApresentado)await apresentarPagina(doc,0);
   else progresso("Arquivo incluído na biblioteca.");
   atualizarBiblioteca();const details=$("[data-present-import]");if(details)details.open=false;fecharImportacao();
 }catch(e){if(doc&&!bibliotecaLocal.includes(doc))await doc.dispose?.();progresso(e.message||"Não foi possível importar.","error");status(e.message||"Falha na importação.","error");}
 finally{apresentacaoOcupada=false;}
}
$("[data-present-file]")?.addEventListener("change",async e=>{const files=[...e.target.files];e.target.value="";for(let i=0;i<files.length;i++)await importarArquivo(files[i],i===0&&!arquivoApresentado);});
for(const b of root.querySelectorAll("[data-present-library-toggle]"))b.onclick=()=>{const open=$("[data-present-library]").hidden;setPresenterPanel(open?"library":null,{focus:open});if(open){atualizarBiblioteca();refreshDecks();}else presenterReturnFocus("library");};
$("[data-present-notes-toggle]")?.addEventListener("click",()=>{const open=$("[data-present-notes]").hidden;const menu=$(".studio-options");if(menu)menu.open=false;setPresenterPanel(open?"notes":null,{focus:open});if(open)atualizarBiblioteca();else presenterReturnFocus("notes");});
$("[data-present-notes-close]")?.addEventListener("click",()=>{setPresenterPanel(null);presenterReturnFocus("notes");});
$("[data-present-note]")?.addEventListener("input",e=>{if(notesKey)notasPrivadas.set(notesKey,e.target.value);});
root.addEventListener("keydown",e=>{
 if(!host||!joined||state?.presenterControl?.uid!==uid||$("[data-slides-panel]").hidden||apresentacaoOcupada||actionBusy||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.("input,textarea,select,button,summary,[contenteditable]"))return;
 if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
 const a=state?.apresentacao,total=a?.total||state?.slides?.length||0;if(!total)return;
 const index=a?a.indice:state.slide,wanted=e.key==="Home"?0:e.key==="End"?total-1:e.key==="ArrowLeft"?index-1:index+1;
 if(wanted<0||wanted>=total||wanted===index)return;
 e.preventDefault();if(a?.bibliotecaSalva)navigateSavedDeck(wanted);else if(a&&arquivoApresentado)escolherPagina(arquivoApresentado,wanted);else if(!a)act("slide",{indice:wanted});
});
$("[data-present-go]")?.addEventListener("click",()=>{const i=Number($("[data-present-jump]").value)-1;if(state?.apresentacao?.bibliotecaSalva)navigateSavedDeck(i);else escolherPagina(arquivoApresentado,i);});
$("[data-present-free]")?.addEventListener("change",async e=>{const wanted=e.target.checked;if(!await act("presenter_navegacao",{valor:wanted}))e.target.checked=!wanted;});
function atualizarConsulta(a){
 const container=$("[data-anot-individuais]");if(container){const ids=a?.anotacoes?.autorizados||[],ps=state?.participantes?.filter(p=>p.id!==uid&&p.id>0)||[];const sig=JSON.stringify([a?.id,ids,ps.map(p=>[p.id,p.nome])]);if(sig!==permissionSignature){permissionSignature=sig;container.replaceChildren();if(a&&ps.length){const title=document.createElement("strong");title.textContent="Permissões individuais";container.append(title);for(const p of ps){const label=document.createElement("label"),check=document.createElement("input");check.type="checkbox";check.checked=ids.includes(p.id);check.onchange=async()=>{const wanted=check.checked;check.disabled=true;if(!await act("anot_individual",{pagina:a.id,usuario:p.id,valor:wanted}))check.checked=!wanted;check.disabled=false;};label.append(check,document.createTextNode(p.nome));container.append(label);}}}}

 const check=$("[data-present-free]");if(check)check.checked=!!a?.navegacaoLivre;
 const panel=$("[data-present-browse]"),dialog=$("[data-present-preview]");if(!panel)return;
 const allowed=!!a?.navegacaoLivre&&a.paginas?.length>1;
 panel.hidden=!allowed;
 if(!allowed){if(dialog.open)dialog.close();$("[data-present-preview-img]").removeAttribute("src");return;}
 if(dialog.open&&dialog.dataset.documento!==a.documento)dialog.close();
 const sig=JSON.stringify(a.paginas);if(sig===browseSignature)return;browseSignature=sig;
 const select=$("[data-present-page-select]"),old=select.value;select.replaceChildren();for(const p of a.paginas){const o=document.createElement("option");o.value=p.id;o.textContent="Página "+(p.indice+1);select.append(o);}if([...select.options].some(x=>x.value===old))select.value=old;
}
$("[data-present-open-page]")?.addEventListener("click",()=>{
 const a=state?.apresentacao,select=$("[data-present-page-select]"),p=a?.paginas?.find(x=>x.id===select.value);if(!a?.navegacaoLivre||!p)return;
 const d=$("[data-present-preview]");d.dataset.documento=a.documento;$("[data-present-preview-title]").textContent="Consulta individual · página "+(p.indice+1);$("[data-present-preview-img]").src=roomBase+"apresentacao/"+p.id+"/";d.showModal();
});
$("[data-present-preview-close]")?.addEventListener("click",()=>{$("[data-present-preview]").close();$("[data-present-preview-img]").removeAttribute("src");});
$("[data-present-export]")?.addEventListener("click",async()=>{try{await annotations.exportar();}catch(e){status(e.message||"Não foi possível exportar.");}});
$("[data-present-export-pdf]")?.addEventListener("click",async()=>{
 const doc=arquivoApresentado;if(!host||!joined||!doc||apresentacaoOcupada)return;
 apresentacaoOcupada=true;previewGeneration++;const e=epoch;
 try{
  const snapshot=await request("presenter_exportar",{documento:doc.documento});if(snapshot.total!==doc.total)throw Error("Documento divergente.");
  const annotationsByPage=new Map(snapshot.paginas.map(p=>[p.indice,p.itens])),writer=window.ZenMeetExport.pdfWriter(doc.total);
  for(let i=0;i<doc.total;i++){
   if(!joined||epoch!==e)throw Error("Exportação interrompida.");
   progresso("Exportando página "+(i+1)+" de "+doc.total+"…");status("Exportando PDF · "+(i+1)+"/"+doc.total);
   const canvas=await doc.render(i);if(annotationsByPage.has(i))await annotations.compor(canvas,annotationsByPage.get(i));await writer.page(canvas);
  }
  if(!joined||epoch!==e)throw Error("Exportação interrompida.");
  const blob=writer.finish(),url=URL.createObjectURL(blob),a=root.ownerDocument.createElement("a");a.href=url;a.download=doc.nome.replace(/\.[^.]+$/,"")+"-anotado.pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);status("PDF anotado gerado.");progresso("PDF anotado gerado.");
 }catch(err){status(err.message);progresso(err.message);}finally{apresentacaoOcupada=false;}
});
function liberarVideo(){
 const v=videoPresentation;if(!v)return;videoPresentation=null;
 v.element.pause();v.element.removeAttribute("src");v.element.load();URL.revokeObjectURL(v.url);v.ctx?.close().catch(()=>{});v.dest?.stream.getTracks().forEach(t=>t.stop());v.stream?.getTracks().forEach(t=>t.stop());
 if($("[data-present-video-player]"))$("[data-present-video-player]").hidden=true;
}
async function iniciarVideo(file){
 if(!host||particular||sfu||!joined||!file||file.size>200*1024*1024||!["video/mp4","video/webm"].includes(file.type))throw Error("Escolha um MP4 ou WebM de até 200 MB.");
 if(videoStarting)throw Error("Aguarde a abertura do vídeo.");
 if(share)await stopShare();
 if(state?.apresentacao||state?.slides?.length)await request("parar_apresentacao").then(s=>apply(s));
 const el=$("[data-present-video]"),capture=el.captureStream||el.mozCaptureStream;
 if(!capture)throw Error("Este navegador não suporta vídeo local compartilhado. Use o compartilhamento de aba.");
 const url=URL.createObjectURL(file),v={element:el,url,ctx:null,dest:null,stream:null,mic:null};videoPresentation=v;videoStarting=true;
 try{
  el.src=url;$("[data-present-video-player]").hidden=false;await el.play();
  if(!joined||videoPresentation!==v)throw Error("Reunião encerrada.");
  v.stream=capture.call(el);if(!v.stream.getVideoTracks().length)throw Error("Não foi possível capturar o vídeo.");
  if(v.stream.getAudioTracks().length){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error("Áudio compartilhado indisponível.");v.ctx=new AC();await v.ctx.resume();v.dest=v.ctx.createMediaStreamDestination();v.ctx.createMediaStreamSource(new MediaStream(v.stream.getAudioTracks())).connect(v.dest);}
  share=v.stream;label("share","Parar vídeo compartilhado",true);openPanel(null);await syncTracks();status("Vídeo local em transmissão. Controle a reprodução no painel.");
 }catch(e){liberarVideo();if(share===v.stream)share=null;await syncTracks().catch(()=>{});throw e;}finally{videoStarting=false;}
}
$("[data-present-video-file]")?.addEventListener("change",async e=>{const file=e.target.files[0];e.target.value="";if(file)try{await iniciarVideo(file);}catch(err){status(err.message||"Vídeo indisponível.");}});
$("[data-present-video-stop]")?.addEventListener("click",()=>stopShare().catch(e=>status(e.message)));
let privateGoogle=null,privateGoogleOp=null;
function cancelPrivateGoogle(){
 if(privateGoogleOp){privateGoogleOp.cancel=true;privateGoogleOp=null;}
 privateGoogle?.cancel();
 const b=$("[data-google-picker]"),cancel=$("[data-google-picker-cancel]");if(b)b.disabled=false;if(cancel)cancel.hidden=true;
}
$("[data-google-picker-cancel]")?.addEventListener("click",cancelPrivateGoogle);
$("[data-google-picker]")?.addEventListener("click",async()=>{
 if(!joined||!host||particular||apresentacaoOcupada||privateGoogleOp)return;
 const b=$("[data-google-picker]"),hint=$("[data-google-picker-status]"),cancel=$("[data-google-picker-cancel]");
 if(!window.ZenMeetGooglePicker){hint.textContent="Seletor indisponível.";return;}
 privateGoogle??=window.ZenMeetGooglePicker.create({clientId:b.dataset.clientId,apiKey:b.dataset.apiKey,appId:b.dataset.appId});
 const op={epoch,cancel:false};privateGoogleOp=op;b.disabled=true;
 const active=()=>joined&&epoch===op.epoch&&privateGoogleOp===op&&!op.cancel;
 try{
  if(!privateGoogle.ready()){
   hint.textContent="Carregando o seletor do Google…";await privateGoogle.prepare();
   if(active()){b.textContent="Autorizar e selecionar arquivo";hint.textContent="Clique novamente para autorizar o Google Drive.";}
   return;
  }
  cancel.hidden=false;hint.textContent="Autorize e selecione um arquivo no Google.";
  const file=await privateGoogle.choose();
  if(!active()||!file)return;
  cancel.hidden=true;
  if(!confirm("Importar e apresentar "+file.name+" para os participantes desta reunião? O arquivo será renderizado localmente.")){hint.textContent="Importação cancelada.";return;}
  if(apresentacaoOcupada)throw Error("Outra apresentação está em processamento. Tente novamente.");
  hint.textContent="Importando documento selecionado…";await importarArquivo(file,true);
 }catch(e){if(active())hint.textContent=e.message||"Não foi possível importar do Drive.";}
 finally{if(privateGoogleOp===op){privateGoogleOp=null;b.disabled=false;cancel.hidden=true;}}
});
async function importarGoogle(){
 const link=$("[data-present-google]").value.trim();if(!link)throw Error("Cole o link do Google Slides.");
 if(apresentacaoOcupada)return;
 apresentacaoOcupada=true;progresso("Buscando o PDF do Google…");let file;
 try{const r=await fetch("/chat/reunioes/"+root.dataset.meet+"/importar-google/",{method:"POST",credentials:"same-origin",headers:{"X-CSRF-Token":csrf,"X-Requested-With":"fetch"},body:new URLSearchParams({link,instancia:instance})});if(!r.ok){const d=await r.json().catch(()=>({}));throw Error(d.erro||"Não foi possível importar Google Slides.");}file=new File([await r.blob()],"Documento Google.pdf",{type:"application/pdf"});}finally{apresentacaoOcupada=false;}
 await importarArquivo(file);
}

root.addEventListener("click",async e=>{
 const b=e.target.closest("[data-action]");if(!b||!joined)return;
 const a=b.dataset.action;if((actionBusy||settingsBusy)&&a!=="leave")return;
 if(a==="leave"&&(actionBusy||settingsBusy)){request("sair").catch(()=>{});cleanup();status("Você saiu da reunião.");return;}const menu=b.closest(".meet-more-menu");if(menu){menu.open=false;menu.querySelector("summary")?.focus();}actionBusy=true;
 try{
 if(a==="mic"){if(mic){stopMic();await syncTracks();}else await startMic();}
 else if(a==="cam"){if(camera){stopCamera();await syncTracks();}else await startCamera();}
 else if(a==="share"){if(share)await stopShare();else{const e=epoch,stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});if(!joined||e!==epoch){stream.getTracks().forEach(t=>t.stop());return;}share=stream;share.getVideoTracks()[0].onended=()=>stopShare().catch(()=>{});label("share","Parar compartilhamento",true);await syncTracks();}}
 else if(a==="hand")await act("mao",{valor:!state.participantes.find(p=>p.id===uid)?.mao});
 else if(a==="chat"){if(focusPresentation)focusPresentation=false;boardFocus=false;setChatOpen($("[data-room-chat]").hidden,true);}
 else if(a==="muteAll")await act("mutar",{todos:true});
 else if(a==="board"||a==="slides"||a==="devices"||a==="people"){openPanel(a);if(a==="devices")await devices();}
 else if(a==="clear"){if(confirm("Limpar todos os elementos do quadro?"))await boardAct("limpar_quadro",{});}
 else if(a==="importGoogle")await importarGoogle();
 else if(a==="stopPresentation"){if(!apresentacaoOcupada&&await act("parar_apresentacao")){arquivoApresentado=null;ultimaPagina=null;previewGeneration++;progresso("Apresentação encerrada. Biblioteca local preservada.");}}
 else if(a==="publish"){if(!apresentacaoOcupada&&await act("slides",{slides:$("[data-slide-text]").value.split(/^\s*---\s*$/m).map(x=>x.trim()).filter(Boolean)})){arquivoApresentado=null;previewGeneration++;fecharImportacao();}}
 else if(a==="prev"||a==="next"){if(apresentacaoOcupada||state?.presenterControl?.uid!==uid)return;if(state.apresentacao?.bibliotecaSalva){await navigateSavedDeck(state.apresentacao.indice+(a==="prev"?-1:1));}else if(state.apresentacao&&arquivoApresentado){await escolherPagina(arquivoApresentado,state.apresentacao.indice+(a==="prev"?-1:1));}else{const i=state.slide+(a==="prev"?-1:1);if(i>=0&&i<state.slides.length)await act("slide",{indice:i});}}
 else if(a==="accept"||a==="decline")await act("rec_consentir",{valor:a==="accept"});
 else if(a==="withdraw")await act("rec_parar");
 else if(a==="rec"){
  if(state.rec==="off")await act("rec_pedir");
  else if(state.rec==="pending"&&state.participantes.every(p=>p.consent)){if(await act("rec_iniciar"))try{await recordStart();}catch(e){await act("rec_parar");throw e;}}
  else await act("rec_parar");
 }
 else if(a==="leave"||a==="end"){if(a==="end"&&!confirm("Encerrar a sala para todos?"))return;if(a==="end"){await request("encerrar");cleanup();status("Reunião encerrada.");}else{try{await request("sair");}catch{}finally{cleanup();status("Você saiu da reunião.");}}if(particular)location.assign("/chat/");}
 }catch(err){status(err.message||"Dispositivo indisponível.","error");}finally{actionBusy=false;}
});
$("[data-output]").onchange=async e=>{try{await escolherSaida(e.target.value);}catch(err){e.target.value=outputId;status("Saída de áudio: "+err.message);}};
for(const [kind,sel] of [["audioinput","[data-mic]"],["videoinput","[data-cam]"]])$(sel).onchange=async()=>{if(settingsBusy||actionBusy)return;settingsBusy=true;const value=$(sel).value,old=preSelect(kind).value;preSelect(kind).value=value;try{if(kind==="audioinput"&&mic)await startMic();if(kind==="videoinput"&&camera)await startCamera();}catch(e){$(sel).value=old;preSelect(kind).value=old;status(e.message);}finally{settingsBusy=false;}};

function detachScreenMarks(){
 screenResize?.disconnect();screenResize=null;
 if(screenOverlay){screenOverlay.video.removeEventListener("resize",sizeScreenMarks);screenOverlay.svg.remove();}
 screenOverlay=null;screenGesture=null;screenRenderVersion=-1;screenTool="pan";
}
function screenAllowed(s){return !!s?.id&&root.dataset.external!=="1"&&(host||s.autor===uid||s.liberado);}
function sizeScreenMarks(){
 const o=screenOverlay;if(!o)return;
 const fit=window.ZenScreenAnnotation.fit(o.video.clientWidth,o.video.clientHeight,o.video.videoWidth,o.video.videoHeight);
 if(!fit||!o.box.classList.contains("has-video")){o.svg.setAttribute("hidden","");return;}
 o.svg.removeAttribute("hidden");const w=1000,h=w*o.video.videoHeight/o.video.videoWidth;
 Object.assign(o.svg.style,{left:(o.video.offsetLeft+fit.left)+"px",top:(o.video.offsetTop+fit.top)+"px",width:fit.width+"px",height:fit.height+"px"});
 o.svg.setAttribute("viewBox","0 0 "+w+" "+h);
 if(o.w!==w||o.h!==h){screenGesture=null;o.w=w;o.h=h;screenRenderVersion=-1;paintScreenMarks();}
}
function paintScreenMarks(){
 const o=screenOverlay;if(!o||!o.w||!o.h)return;
 const s=state?.telaAnotacoes,doc=o.svg.ownerDocument,ns="http://www.w3.org/2000/svg";
 const element=(tag,attrs)=>{const e=doc.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
 const layer=doc.createDocumentFragment();
 for(const item of [...(s?.itens||[]),...(screenGesture?[screenGesture]:[])]){
  const pts=item.pontos.map(([x,y])=>[x*o.w,y*o.h]);if(pts.length<2)continue;
  const [a,b]=[pts[0],pts.at(-1)],style={stroke:item.cor,"stroke-width":item.tipo==="highlight"?18:4,"stroke-linecap":"round","stroke-linejoin":"round",fill:"none",opacity:item.tipo==="highlight"?.42:1};
  if(item.tipo==="rect")layer.append(element("rect",{...style,x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),width:Math.abs(a[0]-b[0]),height:Math.abs(a[1]-b[1])}));
  else if(item.tipo==="arrow"){const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);layer.append(element("polyline",{...style,points:pts.map(p=>p.join(",")).join(" ")}));if(Math.hypot(b[0]-a[0],b[1]-a[1])>2)layer.append(element("polyline",{...style,points:[[b[0]-15*Math.cos(angle-.55),b[1]-15*Math.sin(angle-.55)],b,[b[0]-15*Math.cos(angle+.55),b[1]-15*Math.sin(angle+.55)]].map(p=>p.join(",")).join(" ")}));}
  else layer.append(element("polyline",{...style,points:pts.map(p=>p.join(",")).join(" ")}));
 }
 o.svg.replaceChildren(layer);screenRenderVersion=s?.versao??-1;
}
async function screenAction(a,data={}){
 const s=state?.telaAnotacoes;if(!joined||!s?.id||screenBusy)return false;
 const sessionEpoch=epoch;screenBusy=true;renderScreenMarks();try{const next=await request(a,{...data,tela:s.id,versao:s.versao});if(!joined||epoch!==sessionEpoch)return false;await apply(next);return true;}catch(e){if(epoch===sessionEpoch)status(e.message);return false;}finally{if(epoch===sessionEpoch){screenBusy=false;renderScreenMarks();}}
}
function renderScreenMarks(){
 const s=state?.telaAnotacoes,t=s?.id&&tiles.get(s.autor),panel=$("[data-screen-tools]"),onStage=!!t&&joined&&!t.box.hidden&&(s.autor!==uid||!!share&&!videoPresentation)&&!root.classList.contains("meet-presenting")&&!root.classList.contains("meet-board-open");
 const can=screenAllowed(s)&&onStage;
 if(panel){
  panel.hidden=!onStage;
  const tool=$("[data-screen-tool]"),permit=$("[data-screen-permit]"),clear=$("[data-screen-clear]"),undo=$("[data-screen-undo]");
  if(!can){screenTool="pan";screenGesture=null;}
  tool.value=screenTool;tool.disabled=!can||screenBusy;
  $("[data-screen-color]").disabled=!can;
  undo.disabled=!can||screenBusy||!s?.itens?.some(i=>i.autor===uid);
  clear.hidden=!(host||s?.autor===uid);clear.disabled=!can||screenBusy;
  if(permit){permit.checked=!!s?.liberado;permit.disabled=screenBusy||!onStage;}
 }
 if(!onStage){if(screenOverlay)detachScreenMarks();return;}
 if(!screenOverlay||screenOverlay.id!==s.id||screenOverlay.video!==t.v){
  detachScreenMarks();
  const svg=t.box.ownerDocument.createElementNS("http://www.w3.org/2000/svg","svg");svg.classList.add("meet-screen-overlay");svg.setAttribute("aria-label","Marcações sobre a tela compartilhada");svg.setAttribute("hidden","");t.box.append(svg);
  screenOverlay={id:s.id,video:t.v,box:t.box,svg,w:0,h:0};
  if(typeof ResizeObserver!=="undefined"){screenResize=new ResizeObserver(sizeScreenMarks);screenResize.observe(t.v);}
  t.v.addEventListener("resize",sizeScreenMarks);
  const point=e=>window.ZenScreenAnnotation.point(svg.getBoundingClientRect(),e.clientX,e.clientY);
  svg.onpointerdown=e=>{if(e.button!==0||e.isPrimary===false||screenBusy||screenTool==="pan"||!screenAllowed(state?.telaAnotacoes))return;const p=point(e);if(!p)return;e.preventDefault();svg.setPointerCapture(e.pointerId);screenGesture={pointer:e.pointerId,tipo:screenTool,cor:$("[data-screen-color]").value,pontos:[p,p]};paintScreenMarks();};
  svg.onpointermove=e=>{if(screenGesture?.pointer!==e.pointerId)return;const p=point(e);if(!p)return;const g=screenGesture;if(g.tipo==="arrow"||g.tipo==="rect")g.pontos[1]=p;else{if(g.pontos.length>=60)g.pontos=g.pontos.filter((_,i)=>i%2===0);g.pontos.push(p);}paintScreenMarks();};
  svg.onpointerup=e=>{if(screenGesture?.pointer!==e.pointerId)return;svg.onpointermove(e);const g=screenGesture;screenGesture=null;paintScreenMarks();if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);if(g&&screenAllowed(state?.telaAnotacoes))screenAction("tela_marcar",{tipo:g.tipo,cor:g.cor,pontos:g.pontos});};
  svg.onpointercancel=svg.onlostpointercapture=()=>{screenGesture=null;paintScreenMarks();};
 }
 if(panel)$("[data-screen-tool]").value=screenTool;
 screenOverlay.svg.style.pointerEvents=can&&!screenBusy&&screenTool!=="pan"?"auto":"none";
 sizeScreenMarks();if(screenRenderVersion!==s.versao)paintScreenMarks();
}
$("[data-screen-tool]")?.addEventListener("change",e=>{screenTool=e.target.value;screenGesture=null;renderScreenMarks();});
$("[data-screen-permit]")?.addEventListener("change",e=>screenAction("tela_permissao",{valor:e.target.checked}));
$("[data-screen-undo]")?.addEventListener("click",()=>screenAction("tela_desfazer"));
$("[data-screen-clear]")?.addEventListener("click",()=>{if(confirm("Limpar as marcações desta tela?"))screenAction("tela_limpar");});

window.addEventListener("pagehide",()=>{clearInterval(meterTimer);if(joined)fetch(url,{method:"POST",credentials:"same-origin",keepalive:true,headers:{"X-CSRF-Token":csrf},body:new URLSearchParams({acao:"sair",instancia:instance,dados:"{}"})}).catch(()=>{});cleanup();});
drawBoard();
})();