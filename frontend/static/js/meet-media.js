/* Transport operations: callers provide a session-specific peer/room snapshot. */
(function(){
"use strict";
async function replacePeerTracks(peers,audio,video){
 return Promise.allSettled([...peers].flatMap(p=>[[p.audio,audio],[p.video,video]].filter(([t])=>t?.sender).map(([t,track])=>Promise.resolve().then(()=>t.sender.replaceTrack(track)))));
}
function wantedTracks({micTrack,camera,share}){
 return new Map([["mic",micTrack],["cam",share?null:camera?.getVideoTracks()[0]],["share",share?.getVideoTracks()[0]]]);
}
// Three independent VP8 encodings: camera capture ceiling 1080p/30.
function publishOptions(key,sources,presets){
 const source=key==="mic"?sources.Microphone:key==="cam"?sources.Camera:sources.ScreenShare;
 if(key==="mic")return {source,name:key,simulcast:false};
 if(!presets?.h360||!presets?.h720||!presets?.h1080)throw Error("SDK sem perfis de vídeo necessários.");
 const layers=[presets.h360,presets.h720];
 return {source,name:key,simulcast:true,videoCodec:"vp8",backupCodec:false,...(key==="cam"?{videoEncoding:{maxBitrate:3500000,maxFramerate:30},videoSimulcastLayers:layers}:{screenShareEncoding:{maxBitrate:3500000,maxFramerate:30},screenShareSimulcastLayers:layers})};
}
function focusId({visible,sharing,localShare,pinned,designated,active,layout,uid}){
 const eligible=id=>id!=null&&visible.has(id);
 return [sharing,localShare?uid:null,pinned,layout==="speaker"?designated:null,layout==="speaker"?active:null].find(eligible)??null;
}
// Paginate a single participant list; the focus does not consume a thumbnail slot.
function cameraPage({ids,page=0,sharing,localShare,pinned,designated,active,layout,uid,railOnly=false,railHidden=false}){
 const all=[...new Set(ids)],available=new Set(all);
 const focus=railOnly||railHidden?null:focusId({visible:available,sharing,localShare,pinned,designated,active,layout,uid});
 const rest=all.filter(id=>id!==focus),size=railOnly||focus!==null?4:9;
 const pages=Math.max(1,Math.ceil(rest.length/size));
 const index=Math.max(0,Math.min(pages-1,Number.isInteger(page)?page:0));
 const visible=new Set(railHidden?[]:[...(focus===null?[]:[focus]),...rest.slice(index*size,(index+1)*size)]);
 return {focus,visible,page:index,pages,total:all.length,railOnly};
}
function receptionProfile({id,visible,focus,railOnly=false}){
 if(!visible.has(id))return "off";
 return railOnly?"thumbnail":focus==null?"standard":id===focus?"highlight":"thumbnail";
}
// Cache desired state, not the asynchronous isSubscribed observation.
function reconcileSubscriptions({participants,plan,qualities,desired,requested}){
 const videos=[];
 for(const p of participants)for(const pub of p.trackPublications.values()){
  const profile=receptionProfile({id:Number(p.identity),...plan});
  const yes=pub.kind==="audio"||pub.kind==="video"&&profile!=="off";
  if(!yes){if(desired.get(pub)!==false){pub.setSubscribed(false);desired.set(pub,false);}requested.delete(pub);continue;}
  if(pub.kind==="audio"){if(desired.get(pub)!==true){pub.setSubscribed(true);desired.set(pub,true);}continue;}
  videos.push({pub,profile});
 }
 // Disable off-page video first, then request quality and enable the next page.
 for(const {pub,profile} of videos){
  const q=qualities[profile];
  if(pub.setVideoQuality&&requested.get(pub)!==q){pub.setVideoQuality(q);pub.setVideoFPS?.(30);requested.set(pub,q);}
  if(desired.get(pub)!==true){pub.setSubscribed(true);desired.set(pub,true);}
 }
}
async function syncSfu({participant,sources,presets,published,wanted,isCurrent}){
 for(const [key,old] of published)if(wanted.get(key)!==old){
  if(!isCurrent())return false;
  await participant.unpublishTrack(old,false);if(!isCurrent())return false;published.delete(key);
 }
 for(const [key,track] of wanted)if(track&&track.readyState==="live"&&!published.has(key)){
  if(!isCurrent())return false;
  await participant.publishTrack(track,publishOptions(key,sources,presets));
  if(!isCurrent()){try{await participant.unpublishTrack(track,false);}catch{}return false;}
  published.set(key,track);
 }
 return isCurrent();
}
// Roll back a local offer if signalling failed, so the next ICE restart is possible.
async function restartOffer(pc,send,current){
 if(!current()||pc.signalingState!=="stable")return false;
 let local=false;
 try{
  const offer=await pc.createOffer({iceRestart:true});if(!current())return false;
  await pc.setLocalDescription(offer);local=true;if(!current())return false;
  await send(pc.localDescription.sdp);return current();
 }catch(e){
  if(current()&&local&&pc.signalingState==="have-local-offer")try{await pc.setLocalDescription({type:"rollback"});}catch{/* next recovery may require rejoin */}
  throw e;
 }
}
function sessionListener(current,fn){return (...args)=>{if(current())return fn(...args);};}
function readPeerStats(core,stats,previous,previousVideo,hasMic){
 const inbound=[],reports=[];let rtt=null,jitter=null,level=null;
 stats.forEach(x=>{
  if(x.type==="outbound-rtp"||x.type==="remote-inbound-rtp")reports.push(x);
  if(x.type==="candidate-pair"&&x.state==="succeeded"&&x.nominated&&Number.isFinite(x.currentRoundTripTime))rtt=x.currentRoundTripTime*1000;
  if(x.type==="inbound-rtp"){
   if(Number.isFinite(x.packetsReceived)&&Number.isFinite(x.packetsLost))inbound.push(x);
   if(x.kind==="audio"||x.mediaType==="audio"){if(hasMic&&Number.isFinite(x.audioLevel))level=Math.max(level??0,x.audioLevel);if(Number.isFinite(x.jitter))jitter=Math.max(jitter??0,x.jitter*1000);}
  }
 });
 const delta=core.countersDelta(previous,inbound),sent=core.outgoingVideo(previousVideo,reports);
 return {rtt,jitter,level,loss:delta.loss,counters:delta.counters,sent};
}
window.ZenMeetMedia=Object.freeze({replacePeerTracks,wantedTracks,syncSfu,publishOptions,focusId,cameraPage,receptionProfile,reconcileSubscriptions,restartOffer,sessionListener,readPeerStats});
})();
