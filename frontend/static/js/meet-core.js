/* Pure helpers for local media preferences and connection diagnostics. */
(function(){
"use strict";
const profiles=Object.freeze({economy:{width:320,height:180,fps:15},balanced:{width:640,height:360,fps:24},high:{width:1280,height:720,fps:30},fullhd:{width:1920,height:1080,fps:30}});
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function preferences(raw={}){
 return {quality:Object.hasOwn(profiles,raw.quality)?raw.quality:"balanced",noise:raw.noise!==false,echo:raw.echo!==false,agc:raw.agc!==false,adaptive:raw.adaptive!==false};
}
function videoConstraints(quality,device){
 const p=profiles[quality]||profiles.balanced;
 return {deviceId:device?{exact:device}:undefined,width:{ideal:p.width},height:{ideal:p.height},frameRate:{ideal:p.fps,max:p.fps}};
}
function audioConstraints(p,device){return {deviceId:device?{exact:device}:undefined,echoCancellation:p.echo,noiseSuppression:p.noise,autoGainControl:p.agc};}
function lossDelta(previous,current){
 if(!previous||!current||!Number.isFinite(current.received)||!Number.isFinite(current.lost))return null;
 const received=current.received-previous.received,lost=current.lost-previous.lost;
 return received>=0&&lost>=0&&received+lost>0?100*lost/(received+lost):null;
}
function classify({total,connected,rtt,loss,jitter}){
 if(!total)return "idle";if(!connected)return "offline";
 if(connected<total||rtt>=450||loss>=8||jitter>=80)return "poor";
 if(rtt>=220||loss>=3||jitter>=35)return "fair";
 return Number.isFinite(rtt)||Number.isFinite(loss)||Number.isFinite(jitter)?"good":"unknown";
}
function nextPollDelay(failures){return Math.min(8000,1000*2**Math.max(0,Math.min(3,failures)));}
function speaker(previous,levels,now){
 const best=[...levels].filter(p=>Number.isFinite(p.level)&&p.level>=.025).sort((a,b)=>b.level-a.level)[0];
 if(!best)return previous&&now-previous.lastSound<1800?previous:null;
 if(previous&&best.id!==previous.id&&now-previous.since<2200)return previous;
 const current=levels.find(p=>p.id===previous?.id);
 if(previous&&current?.level>=.025&&best.id!==previous.id&&best.level<current.level*1.5)return {...previous,lastSound:now};
 return {id:best.id,since:previous?.id===best.id?previous.since:now,lastSound:now};
}
function handQueue(participants=[]){
 return participants.filter(p=>p.mao).sort((a,b)=>(a.maoDesde||0)-(b.maoDesde||0)||a.id-b.id);
}
function handPosition(queue,id){return queue.findIndex(p=>p.id===id)+1;}
function participantVolume(global,local){return clamp(Number(global)||0,0,1)*clamp(Number.isFinite(local)?local:1,0,1);}

function mergeChat(previous,incoming){
 if(!Number.isSafeInteger(incoming.chatVer))return incoming;
 const current=previous?.chatVer;
 if(Number.isSafeInteger(current)&&(incoming.chatVer<current||incoming.chatVer===current&&!Array.isArray(incoming.chatReuniao)))return {...incoming,chatVer:current,chatReuniao:previous.chatReuniao||[]};
 // A changed version always arrives with a complete snapshot, including eviction.
 return incoming;
}
function frameDue(last,now,fps=20){
 return !Number.isFinite(last)||now-last>=1000/fps-0.5;
}
function countersDelta(previous,inbound){
 const counters=new Map();let loss=null;
 for(const x of inbound){const counter={received:x.packetsReceived,lost:x.packetsLost},l=lossDelta(previous?.get(x.id),counter);counters.set(x.id,counter);if(l!==null)loss=Math.max(loss??0,l);}
 return {counters,loss};
}

const qualityOrder=["economy","balanced","high","fullhd"];
function adaptiveState(quality){return {quality:qualityOrder.includes(quality)?quality:"balanced",badSince:null,goodSince:null,last:null,changed:null};}
function adaptiveStep(previous,preferred,sample,now){
 const ceiling=Math.max(0,qualityOrder.indexOf(preferred)),p=previous||adaptiveState(preferred),index=Math.min(ceiling,Math.max(0,qualityOrder.indexOf(p.quality)));
 const next={...p,quality:qualityOrder[index],last:now};
 // No conclusion from disconnected peers, missing measurements or interrupted sampling.
 const continuity=p.last!==null&&now>=p.last&&now-p.last<=5000;
 if(sample!=="poor"&&sample!=="good"){next.badSince=next.goodSince=null;return next;}
 next.badSince=sample==="poor"?(continuity?p.badSince??now:now):null;
 next.goodSince=sample==="good"?(continuity?p.goodSince??now:now):null;
 const elapsed=p.changed===null?Infinity:now-p.changed;
 if(sample==="poor"&&index>0&&now-next.badSince>=6000&&elapsed>=10000){next.quality=qualityOrder[index-1];next.changed=now;next.badSince=next.goodSince=null;}
 if(sample==="good"&&index<ceiling&&now-next.goodSince>=20000&&elapsed>=20000){next.quality=qualityOrder[index+1];next.changed=now;next.badSince=next.goodSince=null;}
 return next;
}
function outgoingVideo(previous,reports){
 const counters=new Map(),out=reports.filter(r=>r.type==="outbound-rtp"&&(r.kind==="video"||r.mediaType==="video")&&Number.isFinite(r.bytesSent)&&Number.isFinite(r.timestamp));
 let bps=0,measured=0,limitedCpu=false,limitedBandwidth=false,healthy=0,loss=null,rtt=null,fps=null;
 for(const x of out){
  const old=previous?.get(x.id);counters.set(x.id,{bytes:x.bytesSent,timestamp:x.timestamp});
  if(!old||x.timestamp<=old.timestamp||x.timestamp-old.timestamp>10000||x.bytesSent<=old.bytes)continue;
  const rate=(x.bytesSent-old.bytes)*8000/(x.timestamp-old.timestamp);if(!Number.isFinite(rate))continue;bps+=rate;measured++;
  if(Number.isFinite(x.framesPerSecond))fps=Math.min(fps??Infinity,x.framesPerSecond);
  limitedCpu||=x.qualityLimitationReason==="cpu";limitedBandwidth||=x.qualityLimitationReason==="bandwidth";
  const remote=reports.find(r=>r.type==="remote-inbound-rtp"&&(r.id===x.remoteId||r.localId===x.id));
  const l=Number.isFinite(remote?.fractionLost)&&remote.fractionLost>=0&&remote.fractionLost<=1?remote.fractionLost*100:null;
  const t=Number.isFinite(remote?.roundTripTime)&&remote.roundTripTime>=0?remote.roundTripTime*1000:null;
  if(l!==null)loss=Math.max(loss??0,l);if(t!==null)rtt=Math.max(rtt??0,t);
  if(x.qualityLimitationReason==="none"&&l!==null&&l<3&&t!==null&&t<220)healthy++;
 }
 const grade=!measured?"unknown":limitedCpu||limitedBandwidth||loss>=8||rtt>=450?"poor":healthy===measured?"good":"unknown";
 return {counters,bps:measured?bps:null,grade,limitedCpu,limitedBandwidth,loss,rtt,fps};
}
function cameraConstraints(quality,preferred){
 const p=profiles[quality]||profiles.balanced,lower=qualityOrder.indexOf(quality)<qualityOrder.indexOf(preferred);
 return {width:{ideal:p.width,...(lower?{max:p.width}:{})},height:{ideal:p.height,...(lower?{max:p.height}:{})},frameRate:{ideal:p.fps,max:p.fps}};
}
window.ZenMeetCore=Object.freeze({profiles,preferences,videoConstraints,audioConstraints,lossDelta,classify,nextPollDelay,speaker,participantVolume,handQueue,handPosition,mergeChat,frameDue,countersDelta,adaptiveState,adaptiveStep,outgoingVideo,cameraConstraints});
})();
