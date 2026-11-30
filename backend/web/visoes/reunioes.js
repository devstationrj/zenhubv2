// Protótipo de salas efêmeras em um único processo. Não é um servidor de mídia.
import { randomUUID } from "node:crypto";
import { exigirAba } from "../seguranca.js";
import { contasParaConversar } from "../../dominio/chat.js";
const TTL=2*60*60*1000,MAX=6;
const txt=(x,n)=>typeof x==="string"?x.trim().slice(0,n):"";
const fail=(res,erro,status=400)=>res.status(status).json({erro});
export function registrarReunioes(app,{banco}){
  const salas=new Map();
  // Expiração mesmo se ninguém voltar a consultar o hub. Timer não mantém o processo vivo.
  const timer=setInterval(()=>limpar(),60000);timer.unref?.();
  const auth=exigirAba("chat");
  const base="/chat/reunioes/";
  const limpar=()=>{
    const now=Date.now();
    for(const [id,r] of salas){
      if(now>=r.expira||r.encerrada){salas.delete(id);continue;}
      for(const [uid,p] of r.presentes)if(now-p.ultimo>20000){r.presentes.delete(uid);if(r.rec!=="off")r.rec="off";}
    }
  };
  const sala=(req)=>{limpar();const r=salas.get(req.params.sala);return r&&r.convidados.has(req.usuario.id)?r:null;};
  const nome=u=>u.responsavel?.nome||u.nome||u.username;
  const state=r=>({id:r.id,titulo:r.titulo,host:r.host,expira:r.expira,participantes:[...r.presentes.values()].map(({id,nome,mao,mute,consent,instancia})=>({id,nome,mao,mute,consent,instancia})),board:r.board,boardVer:r.boardVer,slides:r.slides,slide:r.slide,rec:r.rec});
  const noCache=(req,res,next)=>{res.set("Cache-Control","no-store");next();};
  app.get(base,auth,noCache,async(req,res)=>{
    limpar();const contatos=await contasParaConversar(banco,req.usuario);
    return res.renderizar("paginas/reunioes.html",{aba:"chat",titulo:"Reuniões",contatos,salas:[...salas.values()].filter(r=>r.convidados.has(req.usuario.id)).map(r=>({id:r.id,titulo:r.titulo,n:r.presentes.size,organizador:r.host===req.usuario.id}))});
  });
  app.post(base+"nova/",auth,noCache,async(req,res)=>{
    limpar();const titulo=txt(req.body.titulo,100);
    if(!titulo)return fail(res,"Informe o título.");
    const contatos=await contasParaConversar(banco,req.usuario);
    const ids=new Set([req.usuario.id]);
    for(const raw of [].concat(req.body.convidados||[])){
      const id=Number(raw);if(!contatos.some(c=>c.id===id))return fail(res,"Convidado inválido.");ids.add(id);
    }
    if(ids.size>MAX)return fail(res,"Esta demonstração aceita até seis participantes.",409);
    if(salas.size>=50||[...salas.values()].filter(r=>r.host===req.usuario.id).length>=3)return fail(res,"Limite de salas temporárias atingido.",429);
    const id=randomUUID();
    salas.set(id,{id,titulo,host:req.usuario.id,convidados:ids,presentes:new Map(),expira:Date.now()+TTL,board:[],boardVer:0,slides:[],slide:0,rec:"off"});
    return res.redirect(303,base+id+"/");
  });
  app.get(base+":sala/",auth,noCache,(req,res)=>{
    const r=sala(req);if(!r)return fail(res,"Sala inexistente ou expirada.",404);
    return res.renderizar("paginas/reuniao.html",{aba:"chat",titulo:r.titulo,sala_id:r.id,sala_host:r.host===req.usuario.id,expira:r.expira});
  });
  app.post(base+":sala/acao/",auth,noCache,(req,res)=>{
    const r=sala(req);if(!r)return fail(res,"Sala inexistente ou expirada.",404);
    const uid=req.usuario.id,host=uid===r.host,acao=txt(req.body.acao,30);
    let d;try{d=JSON.parse(req.body.dados||"{}");if(!d||typeof d!=="object"||Array.isArray(d))throw Error();}catch{return fail(res,"Pedido inválido.");}
    if(acao==="entrar"){
      if(r.rec!=="off")return fail(res,"Gravação em andamento ou aguardando consentimento. Aguarde o encerramento.",409);
      if(r.presentes.has(uid))return fail(res,"Sua conta já está nesta sala. Feche a outra aba ou aguarde 20 segundos.",409);
      if(r.presentes.size>=MAX)return fail(res,"Sala cheia.",409);
      const instancia=randomUUID();
      r.presentes.set(uid,{id:uid,nome:nome(req.usuario),instancia,ultimo:Date.now(),mao:false,mute:0,consent:false,fila:[]});
      return res.json({instancia,...state(r)});
    }
    const p=r.presentes.get(uid);
    if(!p||p.instancia!==req.body.instancia)return fail(res,"Entre novamente na sala.",409);
    p.ultimo=Date.now();
    if(acao==="poll"){const sinais=p.fila.splice(0);return res.json({...state(r),sinais});}
    if(acao==="sair"){r.presentes.delete(uid);if(r.rec!=="off")r.rec="off";return res.sendStatus(204);}
    if(acao==="encerrar"){if(!host)return fail(res,"Somente o organizador.",403);r.encerrada=true;return res.sendStatus(204);}
    if(acao==="sinal"){
      const alvo=r.presentes.get(Number(d.para)),s=d.sinal;
      if(!alvo||alvo.id===uid||alvo.instancia!==d.instancia||!s||typeof s!=="object"||JSON.stringify(s).length>50000)return fail(res,"Sinal inválido.",409);
      if(!["offer","answer","ice"].includes(s.tipo))return fail(res,"Sinal inválido.");
      if(alvo.fila.length>=256)return fail(res,"Fila de sinalização cheia.",429);
      alvo.fila.push({de:uid,instancia:p.instancia,sinal:s});return res.sendStatus(204);
    }
    if(acao==="mao"){p.mao=d.valor===true;}
    else if(acao==="mutar"){
      if(!host)return fail(res,"Somente o organizador.",403);
      for(const q of r.presentes.values())if(q.id!==uid&&(d.todos===true||q.id===Number(d.id)))q.mute++;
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
