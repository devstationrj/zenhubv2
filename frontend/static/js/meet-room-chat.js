/* Room chat: rendering, unread counts and session-scoped sending. */
(function(){
"use strict";
function unreadCount(messages,lastSeen,uid){const idx=messages.findIndex(m=>m.id===lastSeen);return messages.slice(idx+1).filter(m=>m.autor!==uid).length;}
function create({root,uid,btn,act,isJoined,getEpoch,isVisible}){
 const $=s=>root.querySelector(s);let lastChat="",lastSeenChat="",sending=null;
 const form=$("[data-room-chat-form]"),field=form.elements.texto,send=form.querySelector('[type="submit"]');
 form.onsubmit=async e=>{
  e.preventDefault();const txt=field.value.trim();if(!isJoined()||sending||!txt)return;
  const token={epoch:getEpoch()};sending=token;send.disabled=true;
  const current=()=>sending===token&&isJoined()&&getEpoch()===token.epoch;
  try{if(await act("chat_reuniao",{texto:txt})&&current()&&field.value.trim()===txt)field.value="";}
  finally{if(current()){sending=null;send.disabled=false;if(isVisible()&&!$("[data-room-chat]").hidden)field.focus();}}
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
 if(isVisible()&&!$("[data-room-chat]").hidden)lastSeenChat=last;
 const unread=unreadCount(messages,lastSeenChat,uid),badge=$("[data-chat-badge]");
 const visible=!$("[data-room-chat]").hidden;
 if(badge){badge.hidden=visible||!unread;badge.textContent=unread>99?"99+":String(unread);}
 $("[data-room-chat-count]").textContent=unread&&!visible?String(unread):"";
 if(btn("chat")&&!visible)btn("chat").setAttribute("aria-label",unread?"Abrir chat, "+unread+" mensagens não lidas":"Abrir chat");
}
 function markSeen(){lastSeenChat=lastChat;}
 function reset(){sending=null;send.disabled=false;field.value="";lastChat=lastSeenChat="";$("[data-room-chat-messages]").replaceChildren();$("[data-chat-empty]").hidden=false;const badge=$("[data-chat-badge]");if(badge)badge.hidden=true;$("[data-room-chat-count]").textContent="";}
 return Object.freeze({renderRoomChat,markSeen,reset});
}
window.ZenMeetRoomChat=Object.freeze({create,unreadCount});
})();
