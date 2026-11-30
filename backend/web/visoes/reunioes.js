// Protótipo de salas efêmeras em um único processo. Não é um servidor de mídia.
import { randomUUID } from "node:crypto";
import { exigirAba } from "../seguranca.js";
import { contasParaConversar } from "../../dominio/chat.js";
import { criarMidiaReuniao } from "../meet-media.js";
const TTL_P2P=2*60*60*1000,TTL_SFU=8*60*60*1000;
const txt=(x,n)=>typeof x==="string"?x.trim().slice(0,n):"";
const fail=(res,erro,status=400)=>res.status(status).json({erro});
export function registrarReunioes(app,{banco,config,env,meetMedia}){
  const media=meetMedia??criarMidiaReuniao(config,env);
  const MAX=media?50:6,TTL=media?TTL_SFU:TTL_P2P;
  const salas=new Map();
  // Expiração mesmo se ninguém voltar a consultar o hub. Timer não mantém o processo vivo.
  const timer=setInterval(()=>limpar(),60000);timer.unref?.();
  const auth=exigirAba("chat");
  const base="/chat/reunioes/";
  const limpar=()=>{
    const now=Date.now();
    for(const [id,r] of salas){
      if(now>=r.expira||r.encerrada){salas.delete(id);if(media&&!r.encerrada)media.encerrar(id).catch(()=>{});continue;}
      for(const [uid,p] of r.presentes)if(now-p.ultimo>60000){r.presentes.delete(uid);if(media)media.retirar(id,uid).catch(()=>{});if(r.rec!=="off")r.rec="off";}
    }
  };
  const sala=(req)=>{limpar();const r=salas.get(req.params.sala);return r&&r.convidados.has(req.usuario.id)?r:null;};
  const nome=u=>u.responsavel?.nome||u.nome||u.username;
  const state=(r,ver=-1)=>({id:r.id,titulo:r.titulo,host:r.host,expira:r.expira,limite:r.limite,modo:media?"sfu":"p2p",participantes:[...r.presentes.values()].map(({id,nome,mao,mute,consent,instancia})=>({id,nome,mao,mute,consent,instancia})),...(ver===r.boardVer?{}:{board:r.board}),boardVer:r.boardVer,slides:r.slides,slide:r.slide,rec:r.rec});
  const noCache=(req,res,next)=>{res.set("Cache-Control","no-store");next();};
  if(media)app.get(base+"sdk/",auth,noCache,(_req,res)=>res.type("application/javascript").sendFile(media.sdkFile));
  app.get(base,auth,noCache,async(req,res)=>{
    limpar();const contatos=await contasParaConversar(banco,req.usuario);
    return res.renderizar("paginas/reunioes.html",{aba:"chat",titulo:"Reuniões",contatos,modo_sfu:!!media,limite:MAX,horas:TTL/3600000,salas:[...salas.values()].filter(r=>r.convidados.has(req.usuario.id)).map(r=>({id:r.id,titulo:r.titulo,n:r.presentes.size,limite:r.limite,organizador:r.host===req.usuario.id}))});
  });
  app.post(base+"nova/",auth,noCache,async(req,res)=>{
    limpar();const titulo=txt(req.body.titulo,100);
    if(!titulo)return fail(res,"Informe o título.");
    const contatos=await contasParaConversar(banco,req.usuario);
    const ids=new Set([req.usuario.id]);
    for(const raw of [].concat(req.body.convidados||[])){
      const id=Number(raw);if(!contatos.some(c=>c.id===id))return fail(res,"Convidado inválido.");ids.add(id);
    }
    const limite=media?Number(req.body.limite||50):6;
    if(![10,25,50].includes(limite)&&media)return fail(res,"Capacidade inválida.");
    if(ids.size>limite)return fail(res,"Esta sala aceita até "+limite+" participantes.",409);
    if(salas.size>=50||[...salas.values()].filter(r=>r.host===req.usuario.id).length>=3)return fail(res,"Limite de salas temporárias atingido.",429);
    const id=randomUUID();
    if(media)try{await media.criar(id,limite,TTL/1000);}catch{return fail(res,"Servidor de mídia indisponível. Verifique o LiveKit local.",503);}
    salas.set(id,{id,titulo,limite,host:req.usuario.id,convidados:ids,presentes:new Map(),expira:Date.now()+TTL,board:[],boardVer:0,slides:[],slide:0,rec:"off"});
    return res.redirect(303,base+id+"/");
  });
  app.get(base+":sala/",auth,noCache,(req,res)=>{
    const r=sala(req);if(!r)return fail(res,"Sala inexistente ou expirada.",404);
    return res.renderizar("paginas/reuniao.html",{aba:"chat",titulo:r.titulo,sala_id:r.id,sala_host:r.host===req.usuario.id,expira:r.expira,modo_sfu:!!media,limite:r.limite});
  });
  app.post(base+":sala/acao/",auth,noCache,async(req,res)=>{
    const r=sala(req);if(!r)return fail(res,"Sala inexistente ou expirada.",404);
    const uid=req.usuario.id,host=uid===r.host,acao=txt(req.body.acao,30);
    let d;try{d=JSON.parse(req.body.dados||"{}");if(!d||typeof d!=="object"||Array.isArray(d))throw Error();}catch{return fail(res,"Pedido inválido.");}
    if(acao==="entrar"){
      if(r.rec!=="off")return fail(res,"Gravação em andamento ou aguardando consentimento. Aguarde o encerramento.",409);
      if(r.presentes.has(uid))return fail(res,"Sua conta já está nesta sala. Feche a outra aba ou aguarde 60 segundos.",409);
      if(r.presentes.size>=r.limite)return fail(res,"Sala cheia.",409);
      const instancia=randomUUID();
      r.presentes.set(uid,{id:uid,nome:nome(req.usuario),instancia,ultimo:Date.now(),mao:false,mute:0,consent:false,fila:[]});
      try{const credenciais=media?await media.token(r.id,uid,nome(req.usuario)):null;return res.json({instancia,...state(r),credenciais});}catch{r.presentes.delete(uid);return fail(res,"Não foi possível autorizar a mídia.",503);}
    }
    const p=r.presentes.get(uid);
    if(!p||p.instancia!==req.body.instancia)return fail(res,"Entre novamente na sala.",409);
    p.ultimo=Date.now();
    if(acao==="poll"){const sinais=p.fila.splice(0);return res.json({...state(r,Number.isInteger(d.boardVer)?d.boardVer:-1),sinais});}
    if(acao==="sair"){r.presentes.delete(uid);if(media)await media.retirar(r.id,uid).catch(()=>{});if(r.rec!=="off")r.rec="off";return res.sendStatus(204);}
    if(acao==="encerrar"){if(!host)return fail(res,"Somente o organizador.",403);if(media)try{await media.encerrar(r.id);}catch{return fail(res,"Não foi possível encerrar a mídia. Tente novamente.",503);}r.encerrada=true;return res.sendStatus(204);}
    if(acao==="sinal"){
      if(media)return fail(res,"Sala SFU não utiliza sinalização P2P.",409);
      const alvo=r.presentes.get(Number(d.para)),s=d.sinal;
      if(!alvo||alvo.id===uid||alvo.instancia!==d.instancia||!s||typeof s!=="object"||JSON.stringify(s).length>50000)return fail(res,"Sinal inválido.",409);
      if(!["offer","answer","ice"].includes(s.tipo))return fail(res,"Sinal inválido.");
      if(alvo.fila.length>=256)return fail(res,"Fila de sinalização cheia.",429);
      alvo.fila.push({de:uid,instancia:p.instancia,sinal:s});return res.sendStatus(204);
    }
    if(acao==="mao"){p.mao=d.valor===true;}
    else if(acao==="mutar"){
      if(!host)return fail(res,"Somente o organizador.",403);
      const alvos=[...r.presentes.values()].filter(q=>q.id!==uid&&(d.todos===true||q.id===Number(d.id)));
      if(media)try{await media.silenciar(r.id,alvos.map(q=>q.id));}catch{return fail(res,"Não foi possível silenciar pelo servidor de mídia.",503);}
      for(const q of alvos)q.mute++;
    }else if(acao==="desenhar"){
      const pts=d.pontos;
      if(!Array.isArray(pts)||pts.length<2||pts.length>200||pts.some(v=>!Array.isArray(v)||v.length!==2||v.some(n=>typeof n!=="number"||n<0||n>1))||!/^#[0-9a-f]{6}$/i.test(d.cor)||r.board.length>=250)return fail(res,"Traço inválido ou quadro cheio.");
      r.board.push({pontos:pts,cor:d.cor});r.boardVer++;
    }else if(acao==="limpar_quadro"){
      if(!host)return fail(res,"Somente o organizador limpa o quadro.",403);
      r.board=[];r.boardVer++;
    }else if(acao==="slides"){
      if(!host)return fail(res,"Somente o organizador apresenta slides internos.",403);
      if(!Array.isArray(d.slides)||d.slides.length>30||d.slides.some(s=>typeof s!=="string"||s.length>2000))return fail(res,"Apresentação inválida.");
      r.slides=d.slides;r.slide=0;
    }else if(acao==="slide"){
      if(!host)return fail(res,"Somente o organizador.",403);
      if(!Number.isInteger(d.indice)||d.indice<0||d.indice>=r.slides.length)return fail(res,"Slide inválido.");r.slide=d.indice;
    }else if(acao==="rec_pedir"){
      if(!host||r.rec!=="off")return fail(res,"Ação indisponível.",403);
      r.rec="pending";for(const q of r.presentes.values())q.consent=q.id===uid;
    }else if(acao==="rec_consentir"){
      if(r.rec!=="pending")return fail(res,"Não há pedido de gravação.",409);
      p.consent=d.valor===true;if(!p.consent)r.rec="off";
    }else if(acao==="rec_iniciar"){
      if(!host||r.rec!=="pending"||[...r.presentes.values()].some(q=>!q.consent))return fail(res,"Aguarde o consentimento de todos.",409);
      r.rec="on";
    }else if(acao==="rec_parar"){
      if(!host&&r.rec==="off")return fail(res,"Sem gravação.",409);
      r.rec="off";
    }else return fail(res,"Ação inválida.");
    return res.json(state(r));
  });
}
