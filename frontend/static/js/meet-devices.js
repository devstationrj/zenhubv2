/* Media capture lifecycle. Owns temporary streams until a caller commits them. */
(function(){
"use strict";
function stopStream(stream){for(const track of stream?.getTracks()||[])track.stop();}
async function closeContext(ctx){if(ctx&&ctx.state!=="closed")try{await ctx.close();}catch{}}
async function captureCamera({devices,constraints,isCurrent}){
 const stream=await devices.getUserMedia({video:constraints,audio:false});
 if(!isCurrent()){stopStream(stream);return null;}
 const track=stream.getVideoTracks()[0];if(!track||track.readyState!=="live"){stopStream(stream);throw Error("Câmera indisponível.");}
 return {stream,track};
}
async function captureMic({devices,AudioContext, constraints,volume,isCurrent}){
 const stream=await devices.getUserMedia({audio:constraints,video:false});
 let context=null,destination=null,transferred=false;
 try{
  if(!isCurrent())return null;
  const track=stream.getAudioTracks()[0];if(!track||track.readyState!=="live")throw Error("Microfone indisponível.");
  context=new AudioContext();await context.resume();if(!isCurrent())return null;
  const gain=context.createGain(),analyser=context.createAnalyser();destination=context.createMediaStreamDestination();
  gain.gain.value=volume;analyser.fftSize=512;
  context.createMediaStreamSource(stream).connect(gain);gain.connect(analyser);analyser.connect(destination);
  if(!isCurrent())return null;
  const output=destination.stream.getAudioTracks()[0];if(!output||output.readyState!=="live")throw Error("Saída de áudio indisponível.");
  const result={stream,track,context,gain,analyser,output};
  transferred=true;return result;
 }finally{
  // A context transferred to the caller is the only successful path.
  if(!transferred){stopStream(stream);stopStream(destination?.stream);await closeContext(context);}
 }
}
function releaseMic({stream,output,context}){stopStream(stream);output?.stop();return closeContext(context);}
function deviceOptions(list,kind,outputId=""){
 const items=[["Padrão do sistema",""],...list.filter(d=>d.kind===kind&&d.deviceId).map((d,i)=>[d.label||("Dispositivo "+(i+1)),d.deviceId])];
 if(kind==="audiooutput"&&outputId&&!items.some(x=>x[1]===outputId))items.push(["Saída selecionada",outputId]);
 return items;
}
async function switchOutput(tiles,uid,id,previous){
 const targets=[...tiles].filter(([pid,t])=>pid!==uid&&typeof t.v.setSinkId==="function").map(([,t])=>t.v);
 try{for(const v of targets)await v.setSinkId(id);}
 catch(e){await Promise.allSettled(targets.map(v=>Promise.resolve().then(()=>v.setSinkId(previous))));throw e;}
}
window.ZenMeetDevices=Object.freeze({stopStream,closeContext,captureCamera,captureMic,releaseMic,deviceOptions,switchOutput});
})();
