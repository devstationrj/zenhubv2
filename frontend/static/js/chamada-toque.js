// Toque original gerado localmente, sem dependências ou captura de microfone.
(function(){
"use strict";
if(window.ZenCallTone)return;
let ctx=null,timer=null,mode=null,nodes=new Set();
function unlock(){try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;ctx??=new AC();if(ctx.state!=="running")ctx.resume().catch(()=>{});}catch{}}
function note(freq,delay,duration){if(ctx?.state!=="running")return;const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+delay;o.type="sine";o.frequency.value=freq;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.09,t+.025);g.gain.setValueAtTime(.09,t+duration-.045);g.gain.linearRampToValueAtTime(0,t+duration);o.connect(g);g.connect(ctx.destination);nodes.add(o);o.onended=()=>{nodes.delete(o);o.disconnect();g.disconnect();};o.start(t);o.stop(t+duration);}
function pulse(){if(mode==="incoming"){note(523.25,0,.24);note(659.25,.29,.24);note(783.99,.58,.38);}else if(mode==="outgoing"){note(440,0,.38);note(480,.43,.38);}}
function stop(){clearInterval(timer);timer=null;mode=null;for(const o of nodes){try{o.stop();}catch{}}nodes.clear();}
function start(next){if(mode===next)return;stop();mode=next;unlock();pulse();timer=setInterval(pulse,next==="incoming"?2200:3000);}
// A ativação do usuário pode ocorrer somente no clique ou pointerup, não no pointerdown.
// Não consumir a primeira tentativa enquanto o navegador ainda bloqueia o áudio.
function unlockOnGesture(){if(ctx?.state!=="running")unlock();}
for(const event of ["pointerdown","pointerup","click","keydown"])document.addEventListener(event,unlockOnGesture,{capture:true,passive:true});
window.addEventListener("pagehide",stop);window.ZenCallTone={start,stop,unlock,ready:()=>ctx?.state==="running"};
})();
