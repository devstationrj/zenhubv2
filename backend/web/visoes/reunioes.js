import {criarMonitoramento} from "../meet-monitoramento.js";
import {criarCapacidadeMeet,tetoSfu} from "../meet-capacity.js";
import {criarAuditoriaMeet,listarAuditoriaMeet} from "../meet-audit.js";
import {mesmaSessao,revalidarPresencas,validarSinal,enfileirarSinal,drenarSinais,removerSinaisDe} from "../meet-security.js";
import {instanteParaBanco} from "../../dominio/tempo.js";
import express from "express";
import {ORIGINAL_MAX,salvarOriginal,baixarOriginal,listarVersoesOriginais} from "../meet-originais.js";
import {listarBibliotecaCentral,gerirBibliotecaCentral} from "../meet-library-acl.js";
// Protótipo de salas efêmeras em um único processo. Não é um servidor de mídia.
import { randomUUID } from "node:crypto";
import { criarLobby,modoExterno,criarConviteExterno,hashConviteExterno } from "../../dominio/meet-externos.js";
import { exigirAba,exigirAdministracao,garantirSessao,cabecalhosMeetGoogle } from "../seguranca.js";
import * as chat from "../../dominio/chat.js";
import { SETORES } from "../../dominio/corporativo.js";
import { idDe } from "./comum.js";
import { criarMidiaReuniao } from "../meet-media.js";
import { iceParaPresenca } from "../meet-turn.js";
import { guardarReuniao } from "../../dominio/agenda-reunioes.js";
import { chamadoOrigem } from "../../dominio/integracoes-ux.js";
import { intervaloAgendado, disponibilidadeReunioes } from "../../dominio/disponibilidade.js";
import { validarPagina, importarGoogleSlides } from "../meet-apresentacoes.js";
import { biblioteca,guardarPagina,trocarDocumento,paginasDisponiveis,paginaDisponivel,presenterControl,bumpPresenter,resetPresenterControl,alterarControlePresenter,alterarPaginaSobDemanda,acoesDeck,bibliotecaDeck,limparRascunhoDeck } from "../meet-biblioteca.js";
import { alterarQuadro,boardActions,boardHistoryState,acoesBibliotecaQuadro,bibliotecaQuadro,estadoCompartilhamentoQuadro,alterarCompartilhamentoQuadro } from "../meet-fluxograma.js";
import { estadoAnotacoes, alterarAnotacoes,atualizarTela,estadoTela,alterarTela } from "../meet-anotacoes.js";
const TTL_P2P=2*60*60*1000,TTL_SFU=8*60*60*1000;
// Convites e vagas simultâneas são limites distintos.
const MAX_CONVIDADOS_TOTAL=100;
const txt=(x,n)=>typeof x==="string"?x.trim().slice(0,n):"";
const fail=(res,erro,status=400)=>res.status(status).json({erro});
export function registrarReunioes(app,{banco,config,env,hub,meetMedia,operacional}){
  const media=meetMedia??criarMidiaReuniao(config,env);
  const maxSfu=tetoSfu(config),TTL=media?TTL_SFU:TTL_P2P;
  // O limite persistido da agenda define o transporte imutável. O provedor
  // disponível não transforma uma chamada privada ou reunião pequena em SFU.
  const modoSala=(r)=>r.tipo==="particular"||r.limite<=6?"p2p":"sfu";
  const usaSfu=r=>modoSala(r)==="sfu";
  const midiaSala=r=>usaSfu(r)?media:null;
  const capacidadePedida=raw=>raw===undefined||raw===""?6:typeof raw==="number"||typeof raw==="string"&&/^\d+$/.test(raw)?Number(raw):NaN;
  const capacidadeValida=n=>Number.isInteger(n)&&n>=2&&n<=maxSfu;
  const ttlSala=n=>n>6?TTL_SFU:TTL_P2P;
  const salas=new Map(),capacidade=criarCapacidadeMeet(salas,{sfu:!!media,maxSalas:config.meetMaxRooms,maxPresentes:config.meetMaxParticipants});
  const MAX=media?Math.min(maxSfu,capacidade.limites.presentes):6;
  const capacidadeSfuAtiva=n=>n<=MAX;
  const semCapacidade=()=>Object.assign(Error("Capacidade temporária de reuniões atingida."),{status:429,code:"MEET_CAPACITY"});
  const externos=criarLobby(),pilotoExterno=Boolean(config?.homologacao||config?.debug);
  const gravar=hub?chat.criarGravacoesDoChat({banco,hub}):null;
  const terminadas=new Map();
  // Expiração mesmo se ninguém voltar a consultar o hub. Timer não mantém o processo vivo.
  const timer=setInterval(()=>limpar(),60000);timer.unref?.();
  let verificando=false;
  const sessionTimer=setInterval(async()=>{
    if(verificando||!salas.size)return;verificando=true;
    try{await revalidarPresencas(banco,salas,instanteParaBanco(new Date()),(r,uid)=>{retirarPresenca(r,uid);void auditarMeet({ator:uid,evento:"sessao_revogada",tipo:"sala",alvo:r.id,status:403});});}catch{/* Banco indisponível: os heartbeats e a autenticação HTTP continuam obrigatórios. */}finally{verificando=false;}
  },10000);sessionTimer.unref?.();
  const auth=exigirAba("chat");
  const base="/chat/reunioes/", chamadas="/chat/chamadas/";
  const callLink=id=>chamadas+id+"/";
  const callAllowed=async(r,req)=>{if(!r.convidados.has(req.usuario.id))return false;if(r.tipo!=="particular")return true;if(req.usuario.id!==r.host&&!r.pendentes.has(req.usuario.id)&&!r.aceitos.has(req.usuario.id))return false;const c=await chat.acessoAConversa(banco,req.usuario,r.conversa);return Boolean(c&&!c.encerrado);};
  // Keep a failed SFU removal pending; never race a new token for the same identity.
  function revogarMidia(r,uid,registro){
    if(!midiaSala(r)||!r.midiaCriada||registro.emCurso)return;
    registro.emCurso=true;registro.proxima=Date.now()+10000;
    Promise.resolve().then(()=>media.retirar(r.id,uid)).then(()=>{
      if(r.revogacoesMidia?.get(uid)===registro)r.revogacoesMidia.delete(uid);
    }).catch(()=>{void auditarMeet({ator:uid,evento:"sala_midia_revogacao_falha",tipo:"sala",alvo:r.id,status:503});}).finally(()=>{registro.emCurso=false;});
  }
  function retirarPresenca(r,uid){
    const p=r.presentes.get(uid);if(!p)return;
    r.presentes.delete(uid);if(r.boardShareUid===uid)alterarCompartilhamentoQuadro(r,uid,false,"quadro_parar_compartilhamento");if(r.anotAutorizados?.delete(uid))r.anotVersao=(r.anotVersao||0)+1;if(r.anotLaser?.autor===uid)r.anotLaser=null;
    for(const q of r.presentes.values())removerSinaisDe(q,uid);
    if(r.orador===uid)r.orador=null;
    if(midiaSala(r)&&r.midiaCriada){r.revogacoesMidia??=new Map();const registro={emCurso:false,proxima:0};r.revogacoesMidia.set(uid,registro);revogarMidia(r,uid,registro);}
    if(r.rec!=="off")r.rec="off";
    if(r.tipo==="particular"){r.aceitos.delete(uid);r.pendentes.delete(uid);if(r.limite===2||(!r.presentes.size)||(uid===r.host&&r.chamada==="tocando")){r.encerrada=true;if(midiaSala(r)&&r.midiaCriada)media.encerrar(r.id).catch(()=>{void auditarMeet({ator:r.host,evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:r.id,status:503});});}}
    limparRascunhoDeck(r);presenterControl(r);estadoTela(r);
  }
  const limpar=()=>{
    const now=Date.now();
    for(const [id,t] of terminadas)if(now-t>TTL)terminadas.delete(id);
    for(const [id,r] of salas){
      if(r.tipo==="particular"&&now>=r.toqueFim)r.pendentes.clear();
      if(now>=r.expira||r.encerrada||(r.tipo==="particular"&&r.chamada==="tocando"&&now>=r.toqueFim)){salas.delete(id);externos.invalidar(id);terminadas.set(id,now);if(terminadas.size>2048)terminadas.delete(terminadas.keys().next().value);if(midiaSala(r)&&!r.encerrada&&r.midiaCriada===true)media.encerrar(id).catch(()=>{void auditarMeet({ator:r.host,evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:id,status:503});});continue;}
      for(const [uid,p] of r.presentes)if(now-p.ultimo>60000)retirarPresenca(r,uid);
      for(const [uid,registro] of r.revogacoesMidia||[])if(now>=registro.proxima)revogarMidia(r,uid,registro);
      limparRascunhoDeck(r);
    }
  };
  const estrutura=(id,titulo,host,convidados,limite,inicio,expira,extra={})=>({id,titulo,host,convidados,limite,inicio,expira,presentes:new Map(),board:[],boardVer:0,slides:[],slide:0,rec:"off",tipo:"reuniao",...extra});
  const sala=async(req,{materializar=true}={})=>{
    limpar();const id=req.params.sala;
    if(terminadas.has(id))return null;
    let r=salas.get(id);
    if(r){if(!r.encerrada&&await callAllowed(r,req))return r;if(r.tipo==="particular"&&r.presentes.has(req.usuario.id))retirarPresenca(r,req.usuario.id);return null;}
    if(!/^[0-9a-f-]{36}$/.test(id)||typeof banco.um!=="function")return null;
    const a=await banco.um("SELECT a.* FROM core_meet_agenda a JOIN core_meet_convite c ON c.reuniao_id=a.id WHERE a.id=? AND c.usuario_id=? AND a.encerrada=0",[id,req.usuario.id]);
    if(!a||Number(a.fim)<=Date.now())return null;
    const convidados=new Set((await banco.consultar("SELECT usuario_id FROM core_meet_convite WHERE reuniao_id=?",[id])).map(c=>Number(c.usuario_id)));
    if(terminadas.has(id)||!convidados.has(req.usuario.id))return null;
    if(!salas.has(id)){
      const nova=estrutura(id,a.titulo,Number(a.host_id),convidados,Number(a.limite),Number(a.inicio),Number(a.fim),{agendada:true,midiaCriada:false});
      if(!materializar)return nova;
      if(!capacidade.vagasSala())throw semCapacidade();
      salas.set(id,nova);
    }
    const atual=salas.get(id);return atual&&!atual.encerrada&&atual.convidados.has(req.usuario.id)?atual:null;
  };
  async function prepararMidia(r){
    if(!usaSfu(r))return;
    if(!media)throw Error("Servidor SFU indisponível.");
    if(r.midiaCriada!==false)return;
    if(!r.preparando)r.preparando=media.criar(r.id,r.limite,Math.max(60,Math.ceil((r.expira-Date.now())/1000))).then(()=>{r.midiaCriada=true;}).finally(()=>{r.preparando=null;});
    await r.preparando;
  }
  const formato=ms=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}).format(ms);
  const link=id=>base+id+"/";
  const notificar=async(req,ids,texto)=>{
    if(!gravar)return;
    for(const uid of ids){
      if(uid===req.usuario.id)continue;
      try{const cid=await gravar.abrirDireta(req.usuario,uid);if(cid)await gravar.enviar(req.usuario,{id:cid},texto);}catch{/* O convite continua disponível no hub. */}
    }
  };
  const conversaAcessivel=async(req,id)=>id?chat.acessoAConversa(banco,req.usuario,id):null;
  const nome=u=>u.responsavel?.nome||u.nome||u.username;
  const state=(r,ver=-1,anotVer=-1,telaVer=-1)=>(limparRascunhoDeck(r),{id:r.id,titulo:r.titulo,host:r.host,expira:r.expira,limite:r.limite,tipo:r.tipo,chamada:r.chamada||null,chamadaModo:r.chamadaModo||null,chamadaPendentes:r.pendentes?.size||0,modo:modoSala(r),orador:r.presentes.has(r.orador)?r.orador:null,participantes:[...r.presentes.values()].map(({id,nome,mao,maoDesde,mute,consent,instancia,camera,microfone,tela,externo})=>({id,nome,mao,maoDesde:mao?maoDesde||0:0,externo:!!externo,mute,consent,instancia,camera:!!camera,microfone:!!microfone,tela:!!tela})),...(ver===r.boardVer?{}:{board:r.board}),boardVer:r.boardVer,boardHistory:boardHistoryState(r),boardShare:estadoCompartilhamentoQuadro(r),presenterControl:presenterControl(r),telaAnotacoes:estadoTela(r,telaVer),slides:r.slides,slide:r.slide,apresentacao:r.apresentacao?{id:r.apresentacao.id,nome:r.apresentacao.nome,indice:r.apresentacao.indice,total:r.apresentacao.total,documento:r.anotDocumento,bibliotecaSalva:!!biblioteca(r).get(r.anotDocumento)?.salvo,navegacaoLivre:!!r.navegacaoLivre,paginas:paginasDisponiveis(r),anotacoes:estadoAnotacoes(r,anotVer)}:null,chatVer:r.chatVer||0,chatReuniao:r.chatReuniao||[],rec:r.rec});
  const noCache=(req,res,next)=>{res.set("Cache-Control","no-store");next();};
  if(media)app.get(base+"sdk/",auth,noCache,(_req,res)=>res.type("application/javascript").sendFile(media.sdkFile));
  app.get(base,auth,noCache,async(req,res)=>{
    limpar();const contatos=await chat.contasParaConversar(banco,req.usuario);
    const cid=idDe(req.query?.conversa),c=await conversaAcessivel(req,cid);
    if(req.query?.conversa&&(!c||c.encerrado))return fail(res,"Conversa indisponível.",404);
    const chamado=req.query.chamado?await chamadoOrigem(banco,req,req.query.chamado):null;
    if(req.query.chamado&&(!chamado||c))return fail(res,"Origem indisponível.",404);
    const selecionados=c?(await chat.mencionaveisDaConversa(banco,c.id)).filter(p=>p.id!==req.usuario.id).map(p=>p.id):chamado?[Number(chamado.solicitante_id),Number(chamado.responsavel_id)].filter(id=>id&&id!==Number(req.usuario.id)):[];
    // O diretório mantém o escopo da conversa quando a reunião nasce pelo chat.
    const elegiveis=contatos.filter(p=>!c||selecionados.includes(p.id));
    const perfis=await banco.consultar("SELECT p.usuario_id,p.setor FROM core_corp_perfil p JOIN auth_user u ON u.id=p.usuario_id WHERE u.is_active=1 AND p.setor IS NOT NULL");
    const porConta=new Map(perfis.map(p=>[Number(p.usuario_id),p.setor]));
    const gruposConvite=SETORES.map(s=>({id:s.id,nome:s.nome,contatos:elegiveis.filter(p=>porConta.get(Number(p.id))===s.id).map(p=>({...p,selecionado:selecionados.includes(p.id)}))}));
    const outros=elegiveis.filter(p=>!SETORES.some(s=>s.id===porConta.get(Number(p.id)))).map(p=>({...p,selecionado:selecionados.includes(p.id)}));
    if(outros.length)gruposConvite.push({id:"outros",nome:"Outros colaboradores",contatos:outros});
    const agendadas=await banco.consultar("SELECT a.* FROM core_meet_agenda a JOIN core_meet_convite c ON c.reuniao_id=a.id WHERE c.usuario_id=? AND a.encerrada=0 AND a.fim>? ORDER BY a.inicio",[req.usuario.id,Date.now()]);
    const atuais=[...salas.values()].filter(r=>!r.agendada&&r.convidados.has(req.usuario.id)&&r.tipo!=="particular").map(r=>({id:r.id,titulo:r.titulo,n:r.presentes.size,limite:r.limite,organizador:r.host===req.usuario.id}));
    const futuras=agendadas.map(a=>({id:a.id,titulo:a.titulo,inicio:formato(Number(a.inicio)),fim:formato(Number(a.fim)),disponivel:Number(a.inicio)<=Date.now(),organizador:Number(a.host_id)===req.usuario.id,limite:a.limite}));
    return res.renderizar("paginas/reunioes.html",{aba:"chat",titulo:"Reuniões",grupos_convite:gruposConvite,total_contatos:elegiveis.length,conversa_id:cid,agendar:req.query?.agendar==="1"||Boolean(chamado),criar:req.query?.criar==="1"||Boolean(cid)||Boolean(chamado),titulo_sugerido:chamado?"Atendimento TI-"+String(chamado.id).padStart(5,"0"):"",inicio_sugerido:/^\d{4}-\d{2}-\d{2}$/.test(String(req.query?.data||""))?String(req.query.data)+"T09:00":"",modo_sfu:!!media,piloto_externo:pilotoExterno,limite:MAX,limite_convites:MAX_CONVIDADOS_TOTAL,horas:TTL/3600000,salas:atuais,agendadas:futuras});
  });
  const auditarMeet=criarAuditoriaMeet(banco);
  const originais=!!(config.debug||config.homologacao||config.meetOriginais&&config.meetFileKeys);
  async function dadosBiblioteca(req){
    const uid=Number(req.usuario.id),data=await listarBibliotecaCentral(banco,uid,originais),contatos=await chat.contasParaConversar(banco,req.usuario);
    const originals=data.grupos.find(g=>g.tipo==="original");
    if(originals){const versions=await listarVersoesOriginais(banco,originals.itens.map(x=>x.id));for(const item of originals.itens)item.historico=versions.filter(v=>v.item_id===item.id);}
    return {aba:req.veAba("arquivos")?"arquivos":"chat",titulo:"Materiais de reuniões",...data,contatos,originais,originais_cifrados:!!config.meetFileKeys,ver_auditoria:!!req.usuario.is_superuser};
  }
  app.get(base+"biblioteca/",auth,noCache,async(req,res)=>res.renderizar("paginas/meet-biblioteca.html",await dadosBiblioteca(req)));
  app.get(base+"biblioteca/auditoria/",auth,noCache,async(req,res)=>{
    if(!req.usuario.is_superuser)return fail(res,"Acesso indisponível.",404);
    const eventos=(await listarAuditoriaMeet(banco)).map(e=>({...e,quando:formato(Number(e.criado))}));
    return res.renderizar("paginas/meet-auditoria.html",{aba:req.veAba("arquivos")?"arquivos":"chat",titulo:"Auditoria de segurança",eventos});
  });
  const rawOriginal=express.raw({type:"application/octet-stream",limit:ORIGINAL_MAX,inflate:false});
  const podeOriginal=(req,res,next)=>originais?next():fail(res,"Recurso indisponível.",404);
  let originalUploads=0;const uploading=new Set();
  const uploadOriginal=(req,res,next)=>{
    if(!req.is("application/octet-stream"))return fail(res,"Formato de envio inválido.",415);
    const uid=Number(req.usuario.id);
    if(originalUploads>=2||uploading.has(uid))return fail(res,"Outro envio está em andamento.",429);
    originalUploads++;uploading.add(uid);let released=false;
    const deadline=setTimeout(()=>req.destroy(),30000);deadline.unref?.();
    const release=()=>{if(!released){released=true;clearTimeout(deadline);originalUploads--;uploading.delete(uid);}};
    res.once("finish",release);res.once("close",release);
    rawOriginal(req,res,e=>{clearTimeout(deadline);if(e){const code=e.status===413?413:400;void auditarMeet({ator:uid,evento:"original_envio_invalido",tipo:"original",status:code});return fail(res,"Envio inválido ou acima de 2 MiB.",code);}next();});
  };
  async function receberOriginal(req,res,id=null){
    let nome;try{nome=decodeURIComponent(String(req.headers["x-zen-filename"]||""));}catch{return fail(res,"Nome inválido.",400);}
    const result=await salvarOriginal(banco,Number(req.usuario.id),nome,req.body,{id,esperada:id?Number(req.headers["x-zen-version"]):null,sessaoHash:req.sessao?.idHash||"",ring:config.meetFileKeys});
    await auditarMeet({ator:Number(req.usuario.id),evento:id?"original_version":"original_upload",tipo:"original",alvo:result.id||id,status:result.erro?result.status:201});
    if(result.erro)return fail(res,result.erro,result.status);
    return res.status(201).json(result);
  }
  app.post(base+"biblioteca/original/enviar/",auth,noCache,podeOriginal,uploadOriginal,(req,res)=>receberOriginal(req,res));
  app.post(base+"biblioteca/original/:id/versao/",auth,noCache,podeOriginal,uploadOriginal,(req,res)=>receberOriginal(req,res,req.params.id));
  app.get(base+"biblioteca/original/:id/:versao/baixar/",auth,noCache,podeOriginal,async(req,res)=>{
    const result=await baixarOriginal(banco,Number(req.usuario.id),req.params.id,Number(req.params.versao),{ring:config.meetFileKeys,permitirLegado:!config.meetFileKeys&&(config.debug||config.homologacao)});
    await auditarMeet({ator:Number(req.usuario.id),evento:"original_download",tipo:"original",alvo:req.params.id,status:result.erro?result.status:200});
    if(result.erro)return fail(res,result.erro,result.status);
    res.attachment(result.nome);res.type("application/octet-stream");res.set("Cache-Control","private, no-store");return res.send(result.bytes);
  });
  app.post(base+"biblioteca/:tipo/",auth,noCache,async(req,res)=>{
    const uid=Number(req.usuario.id),d=req.body;
    if(req.params.tipo==="original"&&!originais)return fail(res,"Recurso indisponível.",404);
    const result=await gerirBibliotecaCentral(banco,uid,req.params.tipo,d);
    await auditarMeet({ator:uid,evento:"biblioteca_"+d.acao,tipo:req.params.tipo,alvo:d.id,status:result.erro?result.status:200});
    if(result.erro){
      return res.status(result.status).renderizar("paginas/meet-biblioteca.html",{...await dadosBiblioteca(req),erro:result.erro});
    }
    return res.redirect(303,base+"biblioteca/");
  });
  app.post(base+"disponibilidade/",auth,noCache,async(req,res)=>{
    const limite=capacidadePedida(req.body.limite);
    if(!capacidadeValida(limite))return fail(res,"Capacidade inválida.");
    if(limite>6&&!media)return fail(res,"Servidor SFU indisponível para esta capacidade.",503);
    if(limite>6&&!capacidadeSfuAtiva(limite))return fail(res,"Capacidade SFU excede o orçamento de conexões deste ambiente.",409);
    const intervalo=intervaloAgendado(req.body.inicio,req.body.duracao,ttlSala(limite));
    if(!intervalo)return fail(res,"Escolha um horário futuro válido nos próximos 90 dias.");
    const brutos=[].concat(req.body.convidados||[]);
    if(brutos.length>=MAX_CONVIDADOS_TOTAL)return fail(res,"Limite de convidados excedido.");
    const cid=idDe(req.body.conversa),c=await conversaAcessivel(req,cid);
    if(req.body.conversa&&(!c||c.encerrado))return fail(res,"Conversa indisponível.",404);
    const contatos=new Set((await chat.contasParaConversar(banco,req.usuario)).map(p=>Number(p.id)));
    const membros=c?new Set((await chat.mencionaveisDaConversa(banco,c.id)).map(p=>Number(p.id))):null;
    const ids=new Set([Number(req.usuario.id)]);
    for(const raw of brutos){
      const id=idDe(raw);
      if(!id||!contatos.has(id)||(membros&&!membros.has(id)))return fail(res,"Convidado inválido.",403);
      ids.add(id);
    }
    return res.json(await disponibilidadeReunioes(banco,[...ids],intervalo.inicio,intervalo.fim));
  });
  app.post(base+"nova/",auth,noCache,async(req,res)=>{
    limpar();const titulo=txt(req.body.titulo,100);
    if(!titulo)return fail(res,"Informe o título.");
    const contatos=await chat.contasParaConversar(banco,req.usuario),ids=new Set([req.usuario.id]);
    const cid=idDe(req.body.conversa),c=await conversaAcessivel(req,cid);
    if(req.body.conversa&&(!c||c.encerrado))return fail(res,"Conversa indisponível.",404);
    const daConversa=c?new Set((await chat.mencionaveisDaConversa(banco,c.id)).map(p=>p.id)):null;
    for(const raw of [].concat(req.body.convidados||[])){
      const id=Number(raw);if(!contatos.some(c=>c.id===id)||(daConversa&&!daConversa.has(id)))return fail(res,"Convidado inválido para esta conversa.");ids.add(id);
    }
    const limite=capacidadePedida(req.body.limite);
    if(!capacidadeValida(limite))return fail(res,"Capacidade inválida.");
    const sfu=limite>6,ttl=ttlSala(limite);
    if(sfu&&!media)return fail(res,"Servidor SFU indisponível para esta capacidade.",503);
    if(sfu&&!capacidadeSfuAtiva(limite))return fail(res,"Capacidade SFU excede o orçamento de conexões deste ambiente.",409);
    if(ids.size>MAX_CONVIDADOS_TOTAL)return fail(res,"Uma reunião admite até "+MAX_CONVIDADOS_TOTAL+" pessoas na lista de convidados, incluindo o organizador.",409);
    const modo=txt(req.body.modo,20),inicioTexto=txt(req.body.inicio,20),agendada=modo==="agendar"||(!modo&&Boolean(inicioTexto)),id=randomUUID(),now=Date.now();
    if(modo&&!["agora","agendar"].includes(modo))return fail(res,"Modo inválido.");
    let inicio=now,fim=now+ttl;
    if(agendada){
      if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(inicioTexto))return fail(res,"Informe data e hora válidas.");
      inicio=Date.parse(inicioTexto+":00-03:00");
      if(!Number.isFinite(inicio)||new Date(inicio-10800000).toISOString().slice(0,16)!==inicioTexto||inicio<=now||inicio>now+90*86400000)return fail(res,"Agende uma data futura nos próximos 90 dias.");
      const duracao=Number(req.body.duracao||60);
      if(![30,60,120,240,480].includes(duracao)||duracao*60000>ttl)return fail(res,"Duração inválida.");
      fim=inicio+duracao*60000;
      await banco.transacao(tx=>guardarReuniao(tx,{id,titulo,host:req.usuario.id,inicio,fim,limite,ids,ampliavel:!cid}));
      hub?.publicar("agenda");hub?.publicar("visao");
      await notificar(req,ids,"Reunião agendada: "+titulo+" · "+formato(inicio)+" (Brasília) · "+link(id)+" · Confirme a inclusão na sua agenda em Agenda > Convites da agenda.");
      return res.redirect(303,base);
    }
    if(!capacidade.reservar(id,req.usuario.id))return fail(res,"Limite de salas temporárias atingido. Tente novamente após encerrar outra reunião.",429);
    try{
      if(sfu)try{await media.criar(id,limite,ttl/1000);}catch{return fail(res,"Servidor SFU indisponível. Tente novamente mais tarde.",503);}
      try{await banco.transacao(tx=>guardarReuniao(tx,{id,titulo,host:req.usuario.id,inicio,fim,limite,ids,ampliavel:!cid}));}catch(e){if(sfu)await media.encerrar(id).catch(()=>{void auditarMeet({ator:Number(req.usuario.id),evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:id,status:503});});throw e;}
      salas.set(id,estrutura(id,titulo,req.usuario.id,ids,limite,inicio,fim,{agendada:true,midiaCriada:sfu}));
    }finally{capacidade.liberar(id);}
    hub?.publicar("agenda");hub?.publicar("visao");
    await notificar(req,ids,"Reunião iniciada: "+titulo+" · "+link(id));
    return res.redirect(303,link(id));
  });
  // Chamadas são efêmeras, vinculadas à conversa e independentes da agenda.
  app.post([chamadas+"ligar/",base+"ligar/"],auth,noCache,async(req,res)=>{
    limpar();const c=await conversaAcessivel(req,idDe(req.body.conversa));
    if(!c||!["direta","grupo","equipe"].includes(c.tipo)||c.encerrado)return fail(res,"Abra uma conversa individual ou em grupo.",404);
    const modo=req.body.modo===undefined?"video":req.body.modo;
    if(!["audio","video"].includes(modo))return fail(res,"Tipo de chamada inválido.",422);
    const outros=(await chat.mencionaveisDaConversa(banco,c.id)).filter(p=>p.id!==req.usuario.id);
    if(!outros.length||c.tipo==="direta"&&outros.length!==1)return fail(res,"Nenhum contato disponível.",409);
    if(outros.length+1>6)return fail(res,"Esta chamada P2P excede o limite de 6 participantes. Crie uma reunião para grupos maiores.",409);
    const ids=new Set([req.usuario.id,...outros.map(p=>p.id)]);
    limpar();
    if([...salas.values()].some(r=>r.tipo==="particular"&&!r.encerrada&&(ids.has(r.host)&&!r.presentes.size||[...ids].some(uid=>r.presentes.has(uid)||r.pendentes.has(uid)||r.aceitos.has(uid)))))return fail(res,"Um dos participantes já está em uma chamada. Tente novamente.",409);
    if(!capacidade.vagasSala())return fail(res,"Limite de conexões atingido. Tente novamente mais tarde.",429);
    const id=randomUUID(),now=Date.now(),grupo=c.tipo!=="direta",titulo=grupo?"Chamada em grupo · "+(c.nome||c.equipe||"Conversa"):"Chamada · "+outros[0].nome;
    const r=estrutura(id,titulo,req.usuario.id,ids,ids.size,now,now+TTL_P2P,{tipo:"particular",conversa:c.id,chamada:"tocando",chamadaModo:modo,grupo,hostNome:nome(req.usuario),toqueFim:now+90000,pendentes:new Set(outros.map(p=>p.id)),aceitos:new Set([req.usuario.id]),midiaCriada:false});
    salas.set(id,r);
    if(gravar)try{await gravar.enviar(req.usuario,c,"Chamada de "+(modo==="audio"?"áudio":"vídeo")+" iniciada.");}catch{}
    if(req.headers["x-requested-with"]==="fetch")return res.status(201).json({id,link:callLink(id)});
    return res.redirect(303,callLink(id));
  });
  app.get([chamadas+"recebidas/",base+"chamando/"],auth,noCache,async(req,res)=>{
    limpar();const convites=[];
    for(const r of salas.values())if(r.tipo==="particular"&&!r.encerrada&&r.pendentes.has(req.usuario.id)&&Date.now()<r.toqueFim&&await callAllowed(r,req))convites.push({id:r.id,titulo:r.grupo?"Chamada em grupo recebida":"Chamada de "+(r.chamadaModo==="audio"?"áudio":"vídeo")+" recebida",nome:r.hostNome,de:r.host,modo:r.chamadaModo,grupo:r.grupo,conversa:r.grupo?r.titulo:null,link:callLink(r.id)});
    return res.json({convites});
  });
  app.post([chamadas+"recusar/",base+"recusar/"],auth,noCache,async(req,res)=>{
    const r=await sala({...req,params:{sala:txt(req.body.sala,36)}});
    if(!r||r.tipo!=="particular"||!r.pendentes.has(req.usuario.id))return fail(res,"Chamada indisponível.",404);
    r.pendentes.delete(req.usuario.id);
    if(r.chamada==="tocando"&&!r.pendentes.size){r.encerrada=true;if(midiaSala(r)&&r.midiaCriada)await media.encerrar(r.id).catch(()=>{void auditarMeet({ator:r.host,evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:r.id,status:503});});}
    limpar();return res.sendStatus(204);
  });
  app.post(chamadas+"cancelar/",auth,noCache,async(req,res)=>{
    const r=await sala({...req,params:{sala:txt(req.body.sala,36)}});
    if(!r||r.tipo!=="particular"||r.host!==req.usuario.id||r.chamada!=="tocando")return fail(res,"Chamada indisponível.",404);
    r.encerrada=true;if(midiaSala(r)&&r.midiaCriada)await media.encerrar(r.id).catch(()=>{void auditarMeet({ator:r.host,evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:r.id,status:503});});limpar();return res.sendStatus(204);
  });
  const cancelarSala=async(req,res,r,destino)=>{
    if(!r||r.host!==req.usuario.id)return fail(res,"Reunião indisponível.",404);
    if(midiaSala(r)&&r.midiaCriada)try{await media.encerrar(r.id);}catch{await auditarMeet({ator:Number(req.usuario.id),evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:r.id,status:503});return fail(res,"Falha ao encerrar a mídia.",503);}
    if(r.agendada){await banco.executar("UPDATE core_meet_agenda SET encerrada=1,oculta_agenda=1 WHERE id=? AND host_id=?",[r.id,req.usuario.id]);hub?.publicar("agenda");hub?.publicar("visao");}
    const atual=salas.get(r.id);if(atual&&atual!==r){atual.encerrada=true;if(midiaSala(atual)&&atual.midiaCriada)await media.encerrar(atual.id).catch(()=>{void auditarMeet({ator:atual.host,evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:atual.id,status:503});});}
    r.encerrada=true;terminadas.set(r.id,Date.now());if(terminadas.size>2048)terminadas.delete(terminadas.keys().next().value);limpar();return res.redirect(303,destino);
  };
  app.post(base+"cancelar/",auth,noCache,async(req,res)=>cancelarSala(req,res,await sala({...req,params:{sala:txt(req.body.sala,36)}},{materializar:false}),base));
  // A agenda é outra entrada da mesma reunião. Apenas o organizador pode
  // cancelar para todos ou remover uma reunião encerrada do calendário.
  const rotaAgenda="/agenda/reuniao/:id/gerenciar/";
  const agendaDoHost=async req=>/^[0-9a-f-]{36}$/.test(req.params.id)?banco.um("SELECT id,titulo,inicio,fim,encerrada,host_id FROM core_meet_agenda WHERE id=? AND host_id=? AND oculta_agenda=0",[req.params.id,req.usuario.id]):null;
  app.get(rotaAgenda,exigirAba("agenda"),noCache,async(req,res)=>{
    const a=await agendaDoHost(req);if(!a)return fail(res,"Reunião indisponível.",404);
    const ativa=!Number(a.encerrada)&&Number(a.fim)>Date.now();
    return res.renderizar("paginas/agenda_reuniao_gerenciar.html",{aba:"agenda",titulo:a.titulo,reuniao:a,ativa,inicio:formato(Number(a.inicio)),fim:formato(Number(a.fim)),link_sala:link(a.id)});
  });
  app.post(rotaAgenda,exigirAba("agenda"),noCache,async(req,res)=>{
    const a=await agendaDoHost(req);if(!a)return fail(res,"Reunião indisponível.",404);
    if(!Number(a.encerrada)&&Number(a.fim)>Date.now()){
      const r=await sala({...req,params:{sala:a.id}},{materializar:false});
      return cancelarSala(req,res,r,"/agenda/");
    }
    // Não apagar a reunião nem os seus registros: só a projeção na agenda.
    const r=await banco.executar("UPDATE core_meet_agenda SET oculta_agenda=1 WHERE id=? AND host_id=? AND oculta_agenda=0 AND (encerrada=1 OR fim<=?)",[a.id,req.usuario.id,Date.now()]);
    if(!r.alterados)return fail(res,"Reunião indisponível.",404);
    hub?.publicar("agenda");hub?.publicar("visao");
    return res.redirect(303,"/agenda/");
  });
  // Monitoring uses the same per-process room registry but does not mutate it.
  const monitoramento=criarMonitoramento({banco,operacional:operacional?.snapshot,capacidade:()=>capacidade.estado(),configurado:()=>({sfu:!!media,turn:!!config.meetTurn,limiteSalaSfu:media?MAX:0}),pendencias:()=>{let total=0;for(const sala of salas.values())total+=sala.revogacoesMidia?.size||0;return total;}});
  const acessoMonitor=(req,res,next)=>req.usuario?.is_superuser?next():res.sendStatus(404);
  app.get("/administracao/monitoramento/",noCache,exigirAdministracao,acessoMonitor,(req,res)=>res.renderizar("paginas/monitoramento.html",{aba:"administracao",titulo:"Monitoramento da TI"}));
  app.get("/administracao/monitoramento/dados/",noCache,exigirAdministracao,acessoMonitor,async(req,res)=>res.json(await monitoramento()));
  app.get(base+"desempenho/",auth,noCache,(req,res)=>{
    if(!req.usuario.is_superuser)return res.sendStatus(404);
    limpar();const m=process.memoryUsage();
    return res.json({modo:media?"hibrido":"p2p",...capacidade.estado(),maxSalaSfu:media?MAX:0,tetoSfuConfigurado:maxSfu,processo:{rss:m.rss,heapUsed:m.heapUsed,heapTotal:m.heapTotal,external:m.external,arrayBuffers:m.arrayBuffers,uptimeSeconds:Math.floor(process.uptime())}});
  });
  app.get(base+"historico/",auth,noCache,async(req,res)=>{
    const rows=await banco.consultar("SELECT h.nome,h.total,h.primeira,h.ultima,a.titulo FROM core_meet_apresentacao_historico h JOIN core_meet_agenda a ON a.id=h.reuniao_id WHERE a.host_id=? ORDER BY h.ultima DESC LIMIT 100",[req.usuario.id]);
    return res.renderizar("paginas/meet-historico.html",{aba:req.veAba("arquivos")?"arquivos":"chat",titulo:"Histórico de apresentações",registros:rows.map(x=>({...x,ultima:formato(Number(x.ultima))}))});
  });
  app.get(base+":sala/apresentacao/:pagina/",auth,noCache,async(req,res)=>{
    const r=await sala(req),a=r&&paginaDisponivel(r,req.params.pagina,req.usuario.id);
    if(!r||!mesmaSessao(r.presentes.get(req.usuario.id),req)||!a||a.id!==req.params.pagina)return res.sendStatus(404);
    res.set("Cache-Control","private, no-store");return res.type("image/jpeg").send(a.bytes);
  });
  let importacoes=0;
  app.post(base+":sala/importar-google/",auth,noCache,async(req,res)=>{
    const r=await sala(req);
    if(!r||r.tipo==="particular"||r.host!==req.usuario.id||!mesmaSessao(r.presentes.get(req.usuario.id),req)||r.presentes.get(req.usuario.id)?.instancia!==req.body.instancia)return fail(res,"Somente o organizador presente pode importar.",403);
    if(r.importandoGoogle||importacoes>=2||Date.now()-(r.ultimaImportacao||0)<3000)return fail(res,"Aguarde a importação anterior.",429);
    r.importandoGoogle=true;importacoes++;r.ultimaImportacao=Date.now();
    try{const b=await importarGoogleSlides(req.body.link);if(r.encerrada||salas.get(r.id)!==r||!mesmaSessao(r.presentes.get(req.usuario.id),req)||r.presentes.get(req.usuario.id)?.instancia!==req.body.instancia)return fail(res,"Presença expirada.",409);return res.type("application/pdf").attachment("google-slides.pdf").send(b);}catch(e){return fail(res,e.message||"Falha ao importar Google Slides.",422);}finally{r.importandoGoogle=false;importacoes--;}
  });
  // Rotas de convidados deliberadamente fora do prefixo corporativo.
  const politica=async id=>pilotoExterno?banco.um("SELECT e.*,a.inicio,a.fim,a.limite,a.encerrada,a.titulo FROM core_meet_externo e JOIN core_meet_agenda a ON a.id=e.reuniao_id WHERE e.reuniao_id=? AND a.limite<=6 AND a.encerrada=0 AND a.fim>?",[id,Date.now()]):null;
  const protegido=(req,res,next)=>{res.set("Referrer-Policy","no-referrer");if(!pilotoExterno)return res.sendStatus(404);next();};
  const convidado=async(req)=>{
    const p=await politica(req.params.sala);
    const g=req.sessao&&externos.obter(req.params.sala,req.sessao.idHash);
    return p&&g&&p.token_hash===g.tokenHash?{p,g}:null;
  };
  async function salaExterna(p){
    limpar();
    if(terminadas.has(p.reuniao_id)||Number(p.fim)<=Date.now()||Number(p.inicio)>Date.now())return null;
    // A sala em memória só é aberta pelo fluxo interno de um colaborador.
    const r=salas.get(p.reuniao_id);
    return r&&!r.encerrada&&r.tipo==="reuniao"&&!usaSfu(r)?r:null;
  }
  app.get(base+":sala/externos/",auth,noCache,protegido,async(req,res)=>{
    const r=await sala(req);if(!r||r.host!==req.usuario.id||r.tipo!=="reuniao"||usaSfu(r))return res.sendStatus(404);
    const p=await politica(r.id);
    return res.renderizar("paginas/meet-externos-admin.html",{titulo:"Convidados externos",sala:r.id,modo:p?.modo,linkExterno:null});
  });
  app.post(base+":sala/externos/",auth,noCache,protegido,async(req,res)=>{
    const r=await sala(req);if(!r||r.host!==req.usuario.id||r.tipo!=="reuniao"||usaSfu(r))return res.sendStatus(404);
    const modo=modoExterno(req.body.modo);
    if(!modo&&req.body.modo!=="desativar")return fail(res,"Política inválida.");
    // Revogar o convite anterior também remove os participantes externos atuais.
    await banco.transacao(async tx=>{
      await tx.executar("DELETE FROM core_meet_externo WHERE reuniao_id=?",[r.id]);
      if(modo){const novo=criarConviteExterno();await tx.inserir("core_meet_externo",{reuniao_id:r.id,token_hash:novo.hash,modo,criado:Date.now()},{retorno:null});res.locals.linkExterno="/meet/entrar/"+novo.token+"/";}
    });
    externos.invalidar(r.id);
    for(const [id] of r.presentes)if(id<0)retirarPresenca(r,id);
    if(r.rec!=="off")r.rec="off";
    return res.renderizar("paginas/meet-externos-admin.html",{titulo:"Convidados externos",sala:r.id,modo,linkExterno:res.locals.linkExterno||null});
  });
  app.get(base+":sala/externos/fila/",auth,noCache,protegido,async(req,res)=>{
    const r=await sala(req);if(!r||r.host!==req.usuario.id||usaSfu(r))return res.sendStatus(404);
    const p=await politica(r.id);
    return res.json({modo:p?.modo||null,convidados:p?externos.listar(r.id,p.token_hash).filter(g=>g.status!=="recusado"&&!g.ingressou&&!r.presentes.has(g.id)):[],presentes:r.presentes.size,limite:r.limite});
  });
  app.post(base+":sala/externos/decidir/",auth,noCache,protegido,async(req,res)=>{
    const r=await sala(req);if(!r||r.host!==req.usuario.id||usaSfu(r))return res.sendStatus(404);
    const p=await politica(r.id);if(!p)return res.sendStatus(404);
    const id=Number(req.body.id),acao=req.body.decisao;
    if(!Number.isSafeInteger(id)||id>=0)return fail(res,"Convidado inválido.");
    const ok=acao==="remover"?externos.revogar(r.id,p.token_hash,id):externos.decidir(r.id,p.token_hash,id,acao);
    if(!ok)return fail(res,"Solicitação indisponível.",409);
    if(acao==="remover"){retirarPresenca(r,id);void auditarMeet({ator:req.usuario.id,evento:"sala_externo_revogado",tipo:"sala",alvo:r.id,status:200});}
    return res.json({ok:true});
  });
  app.get("/meet/entrar/:token/",noCache,protegido,async(req,res)=>{
    const hash=hashConviteExterno(req.params.token);
    const p=hash&&await banco.um("SELECT a.id FROM core_meet_externo e JOIN core_meet_agenda a ON a.id=e.reuniao_id WHERE e.token_hash=? AND a.limite<=6 AND a.encerrada=0 AND a.fim>?",[hash,Date.now()]);
    if(!p)return res.status(404).type("text/plain").send("Convite indisponível ou expirado.");
    const sessao=await garantirSessao(req,res,{config,banco});
    return res.renderizar("paginas/meet-externo-entrada.html",{csrf:sessao.csrf});
  });
  app.post("/meet/entrar/:token/",noCache,protegido,async(req,res)=>{
    const hash=hashConviteExterno(req.params.token);
    const p=hash&&await banco.um("SELECT e.*,a.fim,a.inicio FROM core_meet_externo e JOIN core_meet_agenda a ON a.id=e.reuniao_id WHERE e.token_hash=? AND a.limite<=6 AND a.encerrada=0 AND a.fim>?",[hash,Date.now()]);
    if(!p||!req.sessao)return res.sendStatus(404);
    const g=externos.solicitar({sala:p.reuniao_id,sessao:req.sessao.idHash,nome:req.body.nome,empresa:req.body.empresa,expira:Number(p.fim),tokenHash:hash,modo:p.modo});
    if(!g)return res.status(400).type("text/plain").send("Informe seu nome (ao menos 3 caracteres) ou tente novamente mais tarde.");
    return res.redirect(303,"/meet/sala/"+g.sala+"/");
  });
  app.get("/meet/sala/:sala/status/",noCache,protegido,async(req,res)=>{
    const a=await convidado(req);if(!a)return res.sendStatus(404);
    const r=await salaExterna(a.p);
    return res.json({status:a.g.status,pronto:a.g.status==="aceito"&&!!r&&r.presentes.has(r.host)&&r.rec==="off"&&r.presentes.size<r.limite});
  });
  app.get("/meet/sala/:sala/",noCache,protegido,async(req,res)=>{
    const a=await convidado(req);if(!a)return res.status(404).type("text/plain").send("Convite indisponível. Solicite um novo link.");
    const r=await salaExterna(a.p);
    if(a.g.status!=="aceito"||!r||!r.presentes.has(r.host)||r.rec!=="off"||r.presentes.size>=r.limite)return res.renderizar("paginas/meet-externo-espera.html",{csrf:req.sessao.csrf,sala:a.g.sala,recusado:a.g.status==="recusado"});
    return res.renderizar("paginas/reuniao.html",{layout_reuniao:"meet-externo-base.html",externo:true,guest_id:a.g.id,guest_nome:a.g.nome,csrf:req.sessao.csrf,titulo:r.titulo,sala_id:r.id,sala_host:false,expira:r.expira,modo_sfu:false,limite:r.limite,total_convidados:0,particular:false,disponivel:true});
  });
  app.get("/meet/sala/:sala/apresentacao/:pagina/",noCache,protegido,async(req,res)=>{
    const a=await convidado(req),r=a&&await salaExterna(a.p);
    if(!r||a.g.status!=="aceito"||!mesmaSessao(r.presentes.get(a.g.id),req)||r.apresentacao?.id!==req.params.pagina)return res.sendStatus(404);
    return res.type("image/jpeg").send(r.apresentacao.bytes);
  });
  app.post("/meet/sala/:sala/acao/",noCache,protegido,async(req,res)=>{
    const a=await convidado(req),r=a&&await salaExterna(a.p);
    if(!r||a.g.status!=="aceito")return fail(res,"Acesso externo encerrado ou não autorizado.",403);
    if(!["entrar","poll","sair","sinal","midia","mao","chat_reuniao","rec_consentir","rec_parar"].includes(req.body.acao))return fail(res,"Ação indisponível para convidados.",403);
    if(req.body.acao==="entrar"&&!r.presentes.has(r.host))return fail(res,"Aguarde o organizador.",409);
    const resultado=await acaoSala(req,res,r,{id:a.g.id,nome:a.g.nome+" · Externo",externo:true});if(req.body.acao==="entrar"&&r.presentes.has(a.g.id))a.g.ingressou=true;return resultado;
  });
  // Só reuniões explicitamente marcadas no momento da criação podem ampliar convites.
  // Reuniões anteriores e originadas de conversas mantêm o escopo original.
  app.get(base+":sala/convites/",auth,noCache,async(req,res)=>{
    const r=await sala(req);if(!r||r.host!==req.usuario.id||r.tipo!=="reuniao")return res.sendStatus(404);
    const allowed=Boolean(await banco.um("SELECT reuniao_id FROM core_meet_ampliavel WHERE reuniao_id=?",[r.id]));
    const contatos=await chat.contasParaConversar(banco,req.usuario);
    return res.json({ampliavel:allowed,limite:MAX_CONVIDADOS_TOTAL,total:r.convidados.size,convidados:contatos.filter(p=>r.convidados.has(p.id)).map(p=>({id:p.id,nome:p.nome,presente:r.presentes.has(p.id)})),disponiveis:allowed?contatos.filter(p=>!r.convidados.has(p.id)).map(p=>({id:p.id,nome:p.nome})):[]});
  });
  app.post(base+":sala/convites/",auth,noCache,async(req,res)=>{
    const r=await sala(req);if(!r||r.host!==req.usuario.id||r.tipo!=="reuniao")return res.sendStatus(404);
    if(r.adicionandoConvites)return fail(res,"Outra atualização está em andamento.",409);
    r.adicionandoConvites=true;
    try{
      if(!await banco.um("SELECT reuniao_id FROM core_meet_ampliavel WHERE reuniao_id=?",[r.id]))return fail(res,"Escopo original da reunião não permite novos convidados internos.",403);
      const raw=[].concat(req.body.convidados||[]);
      if(!raw.length||raw.length>=MAX_CONVIDADOS_TOTAL)return fail(res,"Selecione convidados válidos.");
      const contatos=new Set((await chat.contasParaConversar(banco,req.usuario)).map(p=>Number(p.id)));
      const ids=[...new Set(raw.map(Number))];
      if(ids.some(id=>!Number.isSafeInteger(id)||!contatos.has(id)))return fail(res,"Convidado indisponível.",403);
      const novos=ids.filter(id=>!r.convidados.has(id));
      if(r.convidados.size+novos.length>MAX_CONVIDADOS_TOTAL)return fail(res,"Limite de convidados excedido.",409);
      if(r.encerrada||r.expira<=Date.now())return fail(res,"Reunião encerrada.",409);
      await banco.transacao(async tx=>{
        for(const id of novos)await tx.executar("INSERT INTO core_meet_convite(reuniao_id,usuario_id) VALUES (?,?) ON CONFLICT(reuniao_id,usuario_id) DO NOTHING",[r.id,id]);
        await tx.executar("INSERT INTO core_meet_equipe(reuniao_id,equipe_id) SELECT DISTINCT c.reuniao_id,m.equipe_id FROM core_meet_convite c JOIN core_responsavel r ON r.usuario_id=c.usuario_id JOIN core_equipemembro m ON m.pessoa_id=r.id WHERE c.reuniao_id=? ON CONFLICT(reuniao_id,equipe_id) DO NOTHING",[r.id]);
      });
      for(const id of novos)r.convidados.add(id);
      hub?.publicar("agenda");hub?.publicar("visao");
      await notificar(req,novos,"Convite de reunião: "+r.titulo+" · "+link(r.id)+" · Confirme a inclusão na sua agenda em Agenda > Convites da agenda.");
      return res.json({adicionados:novos.length,total:r.convidados.size});
    }finally{r.adicionandoConvites=false;}
  });
  app.get([chamadas+":sala/",base+":sala/"],auth,noCache,async(req,res)=>{
    const r=await sala(req);if(!r)return fail(res,"Sala inexistente ou expirada.",404);
    if(req.path.startsWith(chamadas)&&r.tipo!=="particular")return fail(res,"Chamada inexistente.",404);
    if(req.path.startsWith(base)&&r.tipo==="particular")return res.redirect(303,callLink(r.id));
    if(usaSfu(r)&&!media)return fail(res,"Servidor SFU indisponível para esta reunião.",503);
    if(usaSfu(r)&&!capacidadeSfuAtiva(r.limite))return fail(res,"Capacidade SFU não habilitada neste ambiente.",409);
    const googlePicker=r.host===req.usuario.id&&r.tipo!=="particular"?config.meetGooglePicker:null;
    if(usaSfu(r)&&media?.origins?.length){const csp=res.get("Content-Security-Policy");if(typeof csp==="string")res.set("Content-Security-Policy",csp.replace("connect-src 'self'","connect-src 'self' "+media.origins.join(" ")));}
    if(googlePicker)cabecalhosMeetGoogle(res);
    return res.renderizar("paginas/reuniao.html",{google_picker:googlePicker,aba:"chat",titulo:r.tipo==="particular"&&!r.grupo&&r.host!==req.usuario.id?"Chamada · "+r.hostNome:r.titulo,chamada_modo:r.chamadaModo||null,chamada_grupo:!!r.grupo,chamada_conversa:r.conversa||null,sala_id:r.id,sala_host:r.host===req.usuario.id,piloto_externo:pilotoExterno&&r.tipo!=="particular"&&!usaSfu(r),expira:r.expira,modo_sfu:usaSfu(r),limite:r.limite,total_convidados:r.convidados.size,particular:r.tipo==="particular",disponivel:r.inicio<=Date.now(),inicio_texto:formato(r.inicio)});
  });
  app.post(base+":sala/acao/",auth,noCache,async(req,res)=>{
    const r=await sala(req);if(!r)return fail(res,"Sala inexistente ou expirada.",404);
    return acaoSala(req,res,r,{id:req.usuario.id,nome:nome(req.usuario),externo:false});
  });
  async function acaoSala(req,res,r,ator){
    const uid=ator.id,host=!ator.externo&&uid===r.host,acao=txt(req.body.acao,30);
    let d;try{d=JSON.parse(req.body.dados||"{}");if(!d||typeof d!=="object"||Array.isArray(d))throw Error();}catch{return fail(res,"Pedido inválido.");}
    if(acao==="entrar"){
      if(!req.sessao?.idHash)return fail(res,"Sessão inválida.",403);
      if(Date.now()<r.inicio)return fail(res,"A reunião ainda não começou.",409);
      if(r.tipo==="particular"&&!host&&!r.pendentes.has(uid)&&!r.aceitos.has(uid))return fail(res,"Convite de chamada expirado.",409);
      if(usaSfu(r)&&!media)return fail(res,"Servidor SFU indisponível para esta reunião.",503);
      if(!capacidadeValida(r.limite)||(r.tipo==="particular"&&r.limite>6)||(usaSfu(r)&&!capacidadeSfuAtiva(r.limite)))return fail(res,"Capacidade de mídia não habilitada neste ambiente.",409);
      if(r.rec!=="off")return fail(res,"Gravação em andamento ou aguardando consentimento. Aguarde o encerramento.",409);
      if(r.revogacoesMidia?.has(uid))return fail(res,"A mídia anterior ainda está sendo encerrada. Tente novamente.",503);
      if(r.presentes.has(uid))return fail(res,"Sua conta já está nesta sala. Feche a outra aba ou aguarde 60 segundos.",409);
      if(r.presentes.size>=r.limite||(!host&&!r.presentes.has(r.host)&&r.presentes.size>=r.limite-1))return fail(res,"Todas as "+r.limite+" vagas simultâneas estão ocupadas. Seu convite continua válido; tente novamente quando houver uma vaga.",409);
      if(!capacidade.vagaPresenca(r))return fail(res,"Limite de conexões simultâneas do ambiente atingido. Tente novamente mais tarde.",429);
      const instancia=randomUUID();
      r.presentes.set(uid,{id:uid,nome:ator.nome,externo:ator.externo,instancia,sessaoHash:req.sessao.idHash,ultimo:Date.now(),mao:false,mute:0,consent:false,fila:[]});
      try{await prepararMidia(r);if(r.encerrada||!salas.has(r.id)){if(midiaSala(r)&&r.midiaCriada)await media.encerrar(r.id).catch(()=>{void auditarMeet({ator:r.host,evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:r.id,status:503});});return fail(res,"Chamada encerrada.",409);}const credenciais=midiaSala(r)?await media.token(r.id,uid,ator.nome):null;if(r.encerrada||salas.get(r.id)!==r||r.presentes.get(uid)?.instancia!==instancia)return fail(res,"Presença expirada.",409);if(r.tipo==="particular"&&uid!==r.host){r.pendentes.delete(uid);r.aceitos.add(uid);r.chamada="aceita";}const iceServers=usaSfu(r)?[]:iceParaPresenca(config.meetTurn,r,instancia);void auditarMeet({ator:uid,evento:"sala_entrada",tipo:"sala",alvo:r.id,status:200});return res.json({instancia,...state(r),credenciais,iceServers});}catch{if(r.presentes.get(uid)?.instancia===instancia)retirarPresenca(r,uid);return fail(res,"Não foi possível autorizar a mídia.",503);}
    }
    const p=r.presentes.get(uid);
    if(!mesmaSessao(p,req)||p.instancia!==req.body.instancia){void auditarMeet({ator:uid,evento:"presenca_negada",tipo:"sala",alvo:r.id,status:409});return fail(res,"Entre novamente na sala.",409);}
    p.ultimo=Date.now();
    if(acao==="poll"){const sinais=drenarSinais(p),snapshot=state(r,Number.isInteger(d.boardVer)?d.boardVer:-1,Number.isInteger(d.anotVer)?d.anotVer:-1,Number.isInteger(d.telaVer)?d.telaVer:-1);if(d.chatVer===snapshot.chatVer)delete snapshot.chatReuniao;return res.json({...snapshot,sinais});}
    if(acao==="sair"){retirarPresenca(r,uid);void auditarMeet({ator:uid,evento:"sala_saida",tipo:"sala",alvo:r.id,status:204});return res.sendStatus(204);}
    if(acao==="encerrar"){if(!host)return fail(res,"Somente o organizador.",403);if(midiaSala(r)&&r.midiaCriada)try{await media.encerrar(r.id);}catch{await auditarMeet({ator:uid,evento:"sala_midia_encerramento_falha",tipo:"sala",alvo:r.id,status:503});return fail(res,"Não foi possível encerrar a mídia. Tente novamente.",503);}if(r.agendada){await banco.executar("UPDATE core_meet_agenda SET encerrada=1 WHERE id=?",[r.id]);hub?.publicar("agenda");hub?.publicar("visao");}r.encerrada=true;void auditarMeet({ator:uid,evento:"sala_encerrada",tipo:"sala",alvo:r.id,status:204});return res.sendStatus(204);}
    if(r.tipo==="particular"&&!["sinal","poll","sair","encerrar","midia"].includes(acao))return fail(res,"Recurso exclusivo de reuniões.",403);
    if(acao==="sinal"){
      if(usaSfu(r))return fail(res,"Sala SFU não utiliza sinalização P2P.",409);
      const alvo=r.presentes.get(Number(d.para)),s=validarSinal(d.sinal);
      if(!alvo||alvo.id===uid||alvo.instancia!==d.instancia||!s)return fail(res,"Sinal inválido.",409);
      if(!enfileirarSinal(p,alvo,s))return fail(res,"Limite de sinalização atingido.",429);
      return res.sendStatus(204);
    }
    if(acao==="midia"){p.camera=d.camera===true;p.microfone=d.microfone===true;atualizarTela(r,p,d,randomUUID);}
    else if(acao==="mao"){const valor=d.valor===true;if(valor&&!p.mao){r.maoSeq=Math.max(Date.now(),(r.maoSeq||0)+1);p.maoDesde=r.maoSeq;}p.mao=valor;if(!valor)p.maoDesde=0;}
    else if(acao==="orador"){if(!host)return fail(res,"Somente o organizador.",403);if(d.id===null){r.orador=null;}else{const alvo=r.presentes.get(Number(d.id));if(!alvo)return fail(res,"Participante não está na sala.",409);r.orador=alvo.id;alvo.mao=false;alvo.maoDesde=0;}}
    else if(acao==="proximo_orador"){if(!host)return fail(res,"Somente o organizador.",403);const alvo=[...r.presentes.values()].filter(x=>x.mao).sort((a,b)=>a.maoDesde-b.maoDesde||a.id-b.id)[0];if(!alvo)return fail(res,"Não há mãos levantadas.",409);r.orador=alvo.id;alvo.mao=false;alvo.maoDesde=0;}
    else if(acao==="baixar_mao"){if(!host)return fail(res,"Somente o organizador.",403);const alvo=r.presentes.get(Number(d.id));if(!alvo)return fail(res,"Participante não está na sala.",409);alvo.mao=false;alvo.maoDesde=0;}
    else if(acao==="mutar"){
      if(!host)return fail(res,"Somente o organizador.",403);
      const alvos=[...r.presentes.values()].filter(q=>q.id!==uid&&(d.todos===true||q.id===Number(d.id)));
      if(midiaSala(r))try{await media.silenciar(r.id,alvos.map(q=>q.id));}catch{return fail(res,"Não foi possível silenciar pelo servidor de mídia.",503);}
      for(const q of alvos)q.mute++;
    }else if(acoesDeck.has(acao)){
      if(ator.externo||!host)return fail(res,"Biblioteca disponível ao organizador interno.",403);
      const result=await bibliotecaDeck(banco,r,uid,host,acao,d,randomUUID,validarPagina,()=>!r.encerrada&&salas.get(r.id)===r&&r.presentes.get(uid)?.instancia===p.instancia);
      if(result.erro)return fail(res,result.erro,result.status);
      if(acao!=="deck_abrir")return res.json(result);
      if(r.agendada&&r.apresentacao)await banco.executar("INSERT INTO core_meet_apresentacao_historico (reuniao_id,documento,nome,total,primeira,ultima) VALUES (?,?,?,?,?,?) ON CONFLICT(reuniao_id,documento) DO UPDATE SET ultima=excluded.ultima",[r.id,r.anotDocumento,r.apresentacao.nome,r.apresentacao.total,Date.now(),Date.now()]);
    }else if(acoesBibliotecaQuadro.has(acao)){
      if(ator.externo||!host)return fail(res,"Biblioteca disponível ao organizador interno.",403);
      const result=await bibliotecaQuadro(banco,r,uid,host,acao,d,()=>!r.encerrada&&salas.get(r.id)===r&&r.presentes.get(uid)?.instancia===p.instancia);
      if(result.erro)return fail(res,result.erro,result.status);
      if(acao!=="quadro_bib_abrir")return res.json(result);
    }else if(acao==="quadro_compartilhar"||acao==="quadro_parar_compartilhamento"){
      if(ator.externo)return fail(res,"Quadro indisponível para convidados externos.",403);
      const erro=alterarCompartilhamentoQuadro(r,uid,host,acao);if(erro)return fail(res,erro.erro,erro.status);
    }else if(boardActions.has(acao)){
      if(ator.externo)return fail(res,"Quadro indisponível para convidados externos.",403);
      const erro=alterarQuadro(r,uid,host,acao,d);if(erro)return fail(res,erro.erro,erro.status);
    }else if(acao==="presenter_controle"||acao==="presenter_pagina_cache"){
      if(ator.externo)return fail(res,"Controle indisponível para convidados externos.",403);
      const erro=alterarControlePresenter(r,uid,host,acao,d,randomUUID);if(erro)return fail(res,erro.erro,erro.status);
    }else if(["presenter_pedir_pagina","presenter_cancelar_pagina","presenter_falhar_pagina","presenter_entregar_pagina"].includes(acao)){
      if(ator.externo)return fail(res,"Controle indisponível para convidados externos.",403);
      const erro=alterarPaginaSobDemanda(r,uid,host,acao,d,randomUUID,validarPagina);if(erro)return fail(res,erro.erro,erro.status);
    }else if(acao==="presenter_exportar"){
      if(!host)return fail(res,"Somente o organizador.",403);
      const doc=biblioteca(r).get(d.documento);
      if(!doc)return fail(res,"Documento indisponível.",404);
      const paginas=r.anotDocumento===d.documento?r.anotPaginas:doc.anotacoes;
      return res.json({documento:d.documento,total:doc.total,paginas:[...(paginas||new Map())].map(([indice,p])=>({indice,itens:p.itens}))});
    }else if(acao==="presenter_navegacao"){
      if(!host)return fail(res,"Somente o organizador.",403);
      r.navegacaoLivre=d.valor===true;
    }else if(acao==="apresentar_pagina"){
      if(!host)return fail(res,"Somente o organizador publica arquivos.",403);
      if(presenterControl(r).uid!==uid)return fail(res,"Retome o controle antes de publicar páginas.",409);
      const a=validarPagina(d);if(!a)return fail(res,"Página inválida ou acima do limite.",422);
      const documento=typeof d.documento==="string"&&/^[0-9a-f-]{36}$/.test(d.documento)?d.documento:randomUUID();
      const pagina={...a,id:randomUUID()};
      if(!guardarPagina(r,documento,pagina))return fail(res,"Biblioteca temporária cheia ou documento incompatível. Encerre a reunião ou compartilhe a tela.",409);
      trocarDocumento(r,documento);r.anotVersao++;r.anotLaser=null;
      r.apresentacao=pagina;r.slides=[];r.slide=0;bumpPresenter(r);
      if(r.agendada){
        await banco.executar("INSERT INTO core_meet_apresentacao_historico (reuniao_id,documento,nome,total,primeira,ultima) VALUES (?,?,?,?,?,?) ON CONFLICT(reuniao_id,documento) DO UPDATE SET ultima=excluded.ultima",[r.id,documento,a.nome,a.total,Date.now(),Date.now()]);
      }
    }else if(acao.startsWith("tela_")){
      if(ator.externo)return fail(res,"Marcações indisponíveis para convidados externos.",403);
      const e=alterarTela(r,uid,acao,d,randomUUID);if(e)return fail(res,e.erro,e.status);
    }else if(acao.startsWith("anot_")){
      if(acao==="anot_laser"&&Date.now()-(p.ultimoLaser||0)<250)return res.json(state(r));
      const e=alterarAnotacoes(r,uid,acao,d,randomUUID);if(e)return fail(res,e.erro,e.status);
      if(acao==="anot_laser")p.ultimoLaser=Date.now();
    }else if(acao==="chat_reuniao"){
      const mensagem=txt(d.texto,500);if(!mensagem)return fail(res,"Digite uma mensagem.");
      if(Date.now()-(p.ultimoChat||0)<500)return fail(res,"Aguarde antes de enviar outra mensagem.",429);
      p.ultimoChat=Date.now();r.chatReuniao??=[];r.chatReuniao.push({id:randomUUID(),autor:uid,nome:p.nome,texto:mensagem,hora:Date.now()});if(r.chatReuniao.length>60)r.chatReuniao.shift();r.chatVer=(r.chatVer||0)+1;
    }else if(acao==="parar_apresentacao"){
      if(!host)return fail(res,"Somente o organizador.",403);r.apresentacao=null;trocarDocumento(r,null);r.slides=[];r.slide=0;resetPresenterControl(r);
    }else if(acao==="slides"){
      if(!host)return fail(res,"Somente o organizador apresenta slides internos.",403);
      if(presenterControl(r).uid!==uid)return fail(res,"Retome o controle antes de publicar slides.",409);
      if(!Array.isArray(d.slides)||d.slides.length>30||d.slides.some(s=>typeof s!=="string"||s.length>2000))return fail(res,"Apresentação inválida.");
      r.apresentacao=null;trocarDocumento(r,null);r.slides=d.slides;r.slide=0;bumpPresenter(r);
    }else if(acao==="slide"){
      if(!host)return fail(res,"Somente o organizador.",403);
      if(presenterControl(r).uid!==uid)return fail(res,"Retome o controle antes de navegar.",409);
      if(!Number.isInteger(d.indice)||d.indice<0||d.indice>=r.slides.length)return fail(res,"Slide inválido.");r.slide=d.indice;bumpPresenter(r);
    }else if(acao==="rec_pedir"){
      if(!host||r.rec!=="off")return fail(res,"Ação indisponível.",403);
      r.rec="pending";for(const q of r.presentes.values())q.consent=q.id===uid;
    }else if(acao==="rec_consentir"){
      if(r.rec!=="pending")return fail(res,"Não há pedido de gravação.",409);
      p.consent=d.valor===true;if(!p.consent)r.rec="off";
    }else if(acao==="rec_iniciar"){
      if(!host||r.rec!=="pending"||[...r.presentes.values()].some(q=>!q.consent))return fail(res,"Aguarde o consentimento de todos.",409);
      r.rec="on";void auditarMeet({ator:uid,evento:"sala_rec_inicio",tipo:"sala",alvo:r.id,status:200});
    }else if(acao==="rec_parar"){
      if(!host&&r.rec==="off")return fail(res,"Sem gravação.",409);
      r.rec="off";void auditarMeet({ator:uid,evento:"sala_rec_fim",tipo:"sala",alvo:r.id,status:200});
    }else return fail(res,"Ação inválida.");
    return res.json(state(r));
  }
  app.use((erro,req,res,next)=>{
    if(erro?.code==="MEET_CAPACITY"&&!res.headersSent){res.set("Retry-After","30");return fail(res,erro.message,429);}
    return next(erro);
  });
}
