/* Local presentation controller. Server remains authoritative for sharing permissions. */
(function(){
"use strict";
function create({root,uid,host,particular,getState,isJoined,getEpoch,act,openPanel}){
 const $=s=>root.querySelector(s);
 let boardShareSeen=-1,boardAutoOpened=false,boardShareBusy=false,boardPreviousPanel=null;
function syncBoardSharing(s){
 const share=s.boardShare||{uid:null,versao:0},button=$("[data-board-share]"),indicator=$("[data-board-share-indicator]"),info=$("[data-board-share-status]");if(!button||particular||root.dataset.external==="1")return;
 if(share.versao<boardShareSeen)return;const active=share.uid!==null,canStop=active&&(share.uid===uid||host),person=s.participantes.find(p=>p.id===share.uid);button.disabled=boardShareBusy||(active&&!canStop);button.setAttribute("aria-pressed",String(active));const label=canStop?"Parar compartilhamento":active?"Quadro compartilhado":"Compartilhar quadro";$("[data-board-share-label]").textContent=label;button.title=label;button.setAttribute("aria-label",label);info.hidden=!active;const msg=active?(share.uid===uid?"Você está compartilhando":(person?.nome||"Participante")+" está compartilhando"):"";if(info.textContent!==msg)info.textContent=msg;if(indicator)indicator.hidden=!active;
 if(share.versao<=boardShareSeen)return;boardShareSeen=share.versao;
 if(active&&share.uid!==uid){const panel=$("[data-board-panel]");if(panel.hidden){boardPreviousPanel=$("[data-slides-panel]").hidden?null:"slides";boardAutoOpened=true;openPanel("board",{focus:false});}}
 else if(!active&&boardAutoOpened){boardAutoOpened=false;if(!$("[data-board-panel]").hidden)openPanel(boardPreviousPanel,{focus:false});boardPreviousPanel=null;}
}
$("[data-board-share]")?.addEventListener("click",async()=>{if(!isJoined()||boardShareBusy)return;const active=getState()?.boardShare?.uid!=null;if(active&&getState().boardShare.uid!==uid&&!host)return;const session=getEpoch();boardShareBusy=true;const button=$("[data-board-share]");button.disabled=true;try{await act(active?"quadro_parar_compartilhamento":"quadro_compartilhar");}finally{if(getEpoch()===session){boardShareBusy=false;if(isJoined()&&getState())syncBoardSharing(getState());}}});
$("[data-board-share-indicator]")?.addEventListener("click",()=>{if(isJoined()&&$("[data-board-panel]").hidden)openPanel("board");});
 function manualNavigation(){boardAutoOpened=false;boardPreviousPanel=null;}
 function reset(){boardShareSeen=-1;boardShareBusy=false;manualNavigation();}
 return Object.freeze({syncBoardSharing,manualNavigation,reset});
}
window.ZenMeetBoardSharing=Object.freeze({create});
})();
