/* Reconcile versioned snapshots and isolate late action responses by session. */
(function(){
"use strict";
function mergeSnapshot(core,previous,incoming,boardVer){
 let s={...core.mergeChat(previous,incoming)};
 const oldScreen=previous?.telaAnotacoes,newScreen=s.telaAnotacoes;
 if(oldScreen&&newScreen){if(newScreen.versao<oldScreen.versao)s.telaAnotacoes=oldScreen;else if(newScreen.versao===oldScreen.versao&&!newScreen.itens)s.telaAnotacoes={...newScreen,itens:oldScreen.itens||[]};}
 if(previous?.boardShare&&(!s.boardShare||s.boardShare.versao<previous.boardShare.versao))s.boardShare=previous.boardShare;
 if(previous?.presenterControl&&s.presenterControl&&s.presenterControl.versao<previous.presenterControl.versao){s.presenterControl=previous.presenterControl;s.apresentacao=previous.apresentacao;s.slides=previous.slides;s.slide=previous.slide;}
 if(s.boardVer<boardVer){s.boardVer=boardVer;s.board=previous?.board||[];s.boardHistory=previous?.boardHistory;}else if(!s.board)s.board=previous?.board||[];
 return s;
}
function createAction({request,apply,status,isJoined,getEpoch}){
 return async function act(a,d={}){
  if(!isJoined())return false;
  const session=getEpoch(),current=()=>isJoined()&&getEpoch()===session;
  try{const s=await request(a,d);if(!current())return false;await apply(s);return current();}catch(e){if(current())status(e.message,"error");return false;}
 };
}
window.ZenMeetSession=Object.freeze({mergeSnapshot,createAction});
})();
