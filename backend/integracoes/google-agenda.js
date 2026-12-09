// Google Calendar: conexão individual, sem leitura de calendários pessoais.
import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv } from "node:crypto";
import { acessoAgendaExportacao, eventosAgendaExportacao } from "../dominio/agenda-exportacao.js";

const SCOPE="https://www.googleapis.com/auth/calendar.app.created";
const API="https://www.googleapis.com/calendar/v3/";
const TOKEN="https://oauth2.googleapis.com/token";
const hash=s=>createHash("sha256").update(s).digest("hex");
const segredo=()=>randomBytes(32).toString("base64url");
export function configurarGoogleAgenda(env){
 if(env.GOOGLE_AGENDA_ENABLED!=="1")return null;
 const clientId=String(env.GOOGLE_AGENDA_CLIENT_ID||"").trim(),clientSecret=String(env.GOOGLE_AGENDA_CLIENT_SECRET||"").trim(),redirect=String(env.GOOGLE_AGENDA_REDIRECT_URI||"").trim();
 const key=Buffer.from(String(env.GOOGLE_AGENDA_TOKEN_KEY||""),"base64url");
 let uri;try{uri=new URL(redirect);}catch{return null;}
 if(!/^[A-Za-z0-9_-]{10,180}\.apps\.googleusercontent\.com$/.test(clientId)||!clientSecret||key.length!==32||uri.protocol!=="https:"||uri.username||uri.password||uri.search||uri.hash||uri.pathname!=="/contas/perfil/google-agenda/callback/")return null;
 return {clientId,clientSecret,redirect,key};
}
function cifrar(key,uid,vinculo,token){
 const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key,iv);
 c.setAAD(Buffer.from(uid+":"+vinculo));
 return Buffer.concat([iv,c.update(token,"utf8"),c.final(),c.getAuthTag()]).toString("base64url");
}
function decifrar(key,row){
 const b=Buffer.from(row.refresh_cifrado,"base64url"),d=createDecipheriv("aes-256-gcm",key,b.subarray(0,12));
 d.setAAD(Buffer.from(row.usuario_id+":"+row.vinculo));d.setAuthTag(b.subarray(-16));
 return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString("utf8");
}
class GoogleErro extends Error{
 constructor(status,codigo){super("Google Agenda indisponível");this.status=status;this.codigo=codigo;}
}
export function criarGoogleAgenda({banco,config,fuso="America/Sao_Paulo",agendar=true,registrar=console}){
 const ativo=Boolean(config),travas=new Map(),pedidos=new Set(),stop=new AbortController();
 const motivoSeguro=e=>["invalid_grant","invalid_client","access_denied","insufficientPermissions","accessNotConfigured","rateLimitExceeded","userRateLimitExceeded","quotaExceeded","dailyLimitExceeded","notFound","forbidden"].includes(e?.codigo)?e.codigo:"outro";
 const diagnostico=(evento,uid,fase,e=null,contagens={})=>{const info={evento,usuario_id:Number(uid),fase,...contagens};if(e){info.http=Number.isInteger(e.status)?e.status:null;info.motivo=motivoSeguro(e);}registrar[e?"warn":"log"]?.("[google-agenda] "+JSON.stringify(info));};
 let lote=null,timer=null,alteracaoTimer=null,alteracaoPendente=null;
 const trava=(uid,fn)=>{
  const anterior=travas.get(uid)||Promise.resolve();
  const p=anterior.catch(()=>{}).then(fn);travas.set(uid,p);
  p.finally(()=>{if(travas.get(uid)===p)travas.delete(uid);}).catch(()=>{});
  return p;
 };
 const chamada=async(url,op={})=>{
  const r=await fetch(url,{...op,redirect:"error",signal:AbortSignal.any([stop.signal,AbortSignal.timeout(12000)])});
  const dados=r.status===204?{}:await r.json().catch(()=>({}));
  if(!r.ok)throw new GoogleErro(r.status,typeof dados.error==="string"?dados.error:String(dados.error?.errors?.[0]?.reason||""));
  return dados;
 };
 const token=body=>chamada(TOKEN,{method:"POST",body:new URLSearchParams({...body,client_id:config.clientId,client_secret:config.clientSecret})});
 const api=(access,route,method="GET",body)=>chamada(API+route,{method,headers:{Authorization:"Bearer "+access,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const revoke=async(refresh)=>chamada("https://oauth2.googleapis.com/revoke",{method:"POST",body:new URLSearchParams({token:refresh})});
 const rowDe=uid=>banco.um("SELECT * FROM core_google_agenda WHERE usuario_id=?",[uid]);
 const endpoint=row=>"calendars/"+encodeURIComponent(row.calendar_id)+"/events";
 async function sincronizar(uid,{verificar=false}={}){
  if(!ativo||stop.signal.aborted)return false;
  return trava(uid,async()=>{
   const row=await rowDe(uid);if(!row||["reconectar","calendario_ausente"].includes(row.estado))return false;
   await banco.executar("UPDATE core_google_agenda SET tentativa=?,estado='sincronizando' WHERE usuario_id=?",[Date.now(),uid]);
   let fase="renovar_token";
   try{
    const t=await token({grant_type:"refresh_token",refresh_token:decifrar(config.key,row)});
    if(!t.access_token)throw new GoogleErro(401,"invalid_grant");
    if(t.refresh_token)await banco.executar("UPDATE core_google_agenda SET refresh_cifrado=? WHERE usuario_id=?",[cifrar(config.key,uid,row.vinculo,t.refresh_token),uid]);
    fase="projetar_eventos";
    const existentes=await banco.consultar("SELECT * FROM core_google_agenda_evento WHERE usuario_id=?",[uid]),mapa=new Map(existentes.map(x=>[x.origem,x]));
    const destino=await eventosAgendaExportacao(banco,uid,fuso,mapa);
    const remocoes=existentes.filter(x=>!destino.has(x.origem));
    const base=endpoint(row);
    let remotos=null;
    // Somente a assinatura dedicada: a revisão manual verifica IDs efetivamente presentes no Google.
    if(verificar){
     fase="verificar_eventos_google";remotos=new Set();
     let pagina="",rodadas=0;
     do{
      const qs=new URLSearchParams({maxResults:"250",fields:"nextPageToken,items(id,status)",showDeleted:"false"});
      if(pagina)qs.set("pageToken",pagina);
      const dados=await api(t.access_token,base+"?"+qs.toString());
      for(const item of dados.items||[])if(item.id&&item.status!=="cancelled")remotos.add(item.id);
      pagina=String(dados.nextPageToken||"");rodadas++;
      if(pagina&&rodadas>=20)throw new GoogleErro(429,"quotaExceeded");
     }while(pagina);
    }
    const mudancas=[...destino].filter(([k,v])=>mapa.get(k)?.hash!==hash(JSON.stringify(v))||(remotos&&!remotos.has(mapa.get(k)?.google_id)));
    fase="enviar_eventos";
    let feito=0,total=remocoes.length+mudancas.length;
    await banco.executar("UPDATE core_google_agenda SET pendentes=? WHERE usuario_id=?",[total,uid]);
    for(const x of remocoes){
     if(feito>=25)break;
     try{await api(t.access_token,base+"/"+x.google_id,"DELETE");}catch(e){if(![404,410].includes(e.status))throw e;}
     await banco.executar("DELETE FROM core_google_agenda_evento WHERE usuario_id=? AND origem=?",[uid,x.origem]);feito++;
    }
    for(const [origem,valor] of mudancas){
     if(feito>=25)break;
     let x=mapa.get(origem);
     // Persistir o ID antes do envio torna a repetição após timeout idempotente.
     if(!x){x={google_id:hash(row.vinculo+":"+origem+":"+randomUUID()),hash:""};await banco.executar("INSERT INTO core_google_agenda_evento(usuario_id,origem,google_id,hash) VALUES (?,?,?,?)",[uid,origem,x.google_id,""]);}
     if(x.hash){
      try{await api(t.access_token,base+"/"+x.google_id,"PUT",valor);}
      catch(e){if(![404,410].includes(e.status))throw e;x.google_id=hash(row.vinculo+":"+origem+":"+randomUUID());await banco.executar("UPDATE core_google_agenda_evento SET google_id=?,hash='' WHERE usuario_id=? AND origem=?",[x.google_id,uid,origem]);x.hash="";}
     }
     if(!x.hash){try{await api(t.access_token,base,"POST",{id:x.google_id,...valor});}catch(e){if(e.status!==409)throw e;await api(t.access_token,base+"/"+x.google_id,"PUT",valor);}}
     await banco.executar("UPDATE core_google_agenda_evento SET hash=? WHERE usuario_id=? AND origem=?",[hash(JSON.stringify(valor)),uid,origem]);feito++;
    }
    await banco.executar("UPDATE core_google_agenda SET estado='vinculado',sucesso=?,pendentes=? WHERE usuario_id=?",[Date.now(),total-feito,uid]);
    if(total||verificar||!Number(row.sucesso))diagnostico("sincronizado",uid,"concluido",null,{elegiveis:destino.size,alteracoes:total,processadas:feito,pendentes:total-feito});
    return true;
   }catch(e){
    const motivo=motivoSeguro(e),limite=[429,503].includes(e.status)||["rateLimitExceeded","userRateLimitExceeded","quotaExceeded","dailyLimitExceeded"].includes(motivo);
    const estado=limite?"limite_api":motivo==="accessNotConfigured"?"api_desabilitada":motivo==="invalid_client"?"cliente_invalido":e.status===404&&fase==="verificar_eventos_google"?"calendario_ausente":motivo==="invalid_grant"||e.status===401||e.status===403?"reconectar":fase==="enviar_eventos"&&e.status===400?"evento_invalido":"erro";
    diagnostico("falha",uid,fase,e);
    await banco.executar("UPDATE core_google_agenda SET estado=? WHERE usuario_id=?",[estado,uid]);return false;
   }
  });
 }
 async function tick(){
  if(lote||stop.signal.aborted||!ativo)return;
  lote=(async()=>{
   await banco.executar("DELETE FROM core_google_agenda_oauth WHERE expira<?",[Date.now()]);
   const contas=await banco.consultar("SELECT usuario_id FROM core_google_agenda WHERE estado NOT IN ('reconectar','calendario_ausente') AND tentativa<? ORDER BY tentativa,usuario_id LIMIT 5",[Date.now()-60000]);
   await Promise.allSettled(contas.map(c=>sincronizar(c.usuario_id)));
  })();
  try{await lote;}catch{registrar.warn?.("[google-agenda] falha_agendador");}finally{lote=null;}
 }
 if(ativo&&agendar){timer=setInterval(()=>{void tick();},30000);timer.unref?.();}
 registrar.log?.("[google-agenda] "+(ativo?(agendar?"ativo; agendador habilitado":"ativo; agendador desabilitado"):"inativo; configuração incompleta ou desligada"));
 async function solicitar(uid,verificar=true){
  if(!ativo||stop.signal.aborted||pedidos.has(uid))return false;
  const r=await rowDe(uid);
  if(!r||r.estado==="reconectar"||r.estado==="calendario_ausente")return false;
  if(pedidos.has(uid)||stop.signal.aborted)return false;
  pedidos.add(uid);
  try{
   await banco.executar("UPDATE core_google_agenda SET tentativa=0 WHERE usuario_id=?",[uid]);
   // Inicia o trabalho sem bloquear a resposta HTTP; a trava serializa por conta.
   void sincronizar(uid,{verificar}).catch(()=>registrar.warn?.("[google-agenda] falha_solicitacao")).finally(()=>pedidos.delete(uid));
   return true;
  }catch{pedidos.delete(uid);return false;}
 }
 function avisarAlteracao(){
  if(!ativo||!agendar||stop.signal.aborted||alteracaoTimer)return;
  // Agrupa mutações próximas; a projeção individual continua aplicando ACL.
  // Marca todas as conexões elegíveis, inclusive quem perdeu acesso a um item.
  alteracaoTimer=setTimeout(()=>{
   alteracaoTimer=null;
   if(stop.signal.aborted)return;
   if(alteracaoPendente){avisarAlteracao();return;}
   alteracaoPendente=(async()=>{
    await banco.executar("UPDATE core_google_agenda SET tentativa=0 WHERE estado NOT IN ('reconectar','calendario_ausente')");
    await tick();
   })().catch(()=>registrar.warn?.("[google-agenda] falha_notificacao_agenda")).finally(()=>{alteracaoPendente=null;});
  },2000);
  alteracaoTimer.unref?.();
 }
 return {ativo,avisarAlteracao,
  async estado(uid){
   const r=await banco.um("SELECT estado,sucesso,pendentes FROM core_google_agenda WHERE usuario_id=?",[uid]);
   if(!r)return null;
   const n=await banco.um("SELECT COUNT(*) AS n FROM core_google_agenda_evento WHERE usuario_id=? AND hash<>''",[uid]);
   let elegiveis=null;try{elegiveis=(await eventosAgendaExportacao(banco,uid,fuso)).size;}catch{/* Não bloquear a página de perfil. */}
   return {estado:r.estado,pendentes:Number(r.pendentes),exportados:Number(n.n),elegiveis,ultimo:Number(r.sucesso)?new Date(Number(r.sucesso)).toLocaleString("pt-BR",{timeZone:fuso}):null};
  },
  async autorizar(uid,sessao){
   if(!ativo)return null;
   return trava(uid,async()=>{
    if(await rowDe(uid))return null;
    const state=segredo(),verifier=segredo();
    await banco.transacao(async tx=>{await tx.executar("DELETE FROM core_google_agenda_oauth WHERE usuario_id=?",[uid]);await tx.executar("INSERT INTO core_google_agenda_oauth(usuario_id,sessao_hash,state_hash,verifier,expira) VALUES (?,?,?,?,?)",[uid,sessao,hash(state),verifier,Date.now()+600000]);});
    const u=new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirect,response_type:"code",scope:SCOPE,access_type:"offline",prompt:"consent select_account",state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"}).toString();
    diagnostico("autorizacao_iniciada",uid,"redirecionar_google");
    return u.toString();
   });
  },
  async concluir(uid,sessao,query){
   if(!ativo||typeof query.state!=="string"||query.state.length>200){diagnostico("callback_recusado",uid,"state_ausente");return false;}
   const ok=await trava(uid,async()=>{
    const s=await banco.um("SELECT * FROM core_google_agenda_oauth WHERE usuario_id=? AND sessao_hash=? AND state_hash=? AND expira>=?",[uid,sessao,hash(query.state),Date.now()]);
    if(!s){diagnostico("callback_recusado",uid,"state_invalido_ou_expirado");return false;}
    const removido=await banco.executar("DELETE FROM core_google_agenda_oauth WHERE usuario_id=? AND sessao_hash=? AND state_hash=?",[uid,sessao,s.state_hash]);
    if(removido.alterados!==1||await rowDe(uid)){diagnostico("callback_recusado",uid,"state_consumido_ou_vinculo_existente");return false;}
    if(query.error==="access_denied"){diagnostico("autorizacao_cancelada",uid,"consentimento");return false;}
    if(typeof query.code!=="string"||query.code.length>4096){diagnostico("callback_recusado",uid,"codigo_ausente");return false;}
    diagnostico("callback_recebido",uid,"trocar_codigo");
    let t,cal,fase="trocar_codigo";
    try{
     t=await token({grant_type:"authorization_code",code:query.code,redirect_uri:config.redirect,code_verifier:s.verifier});
     if(!t.refresh_token||!t.access_token||!String(t.scope||"").split(" ").includes(SCOPE))throw Error("Consentimento incompleto");
     if(!await acessoAgendaExportacao(banco,uid))throw Error("Acesso indisponível");
     fase="criar_calendario";
     cal=await api(t.access_token,"calendars","POST",{summary:"Zen Plus",timeZone:fuso,description:"Compromissos sincronizados pelo Zen Plus."});
     if(typeof cal.id!=="string"||!cal.id||cal.id.length>512)throw Error("Calendário inválido");
     fase="persistir_vinculo";
     const vinculo=randomUUID();
     await banco.executar("INSERT INTO core_google_agenda(usuario_id,vinculo,calendar_id,refresh_cifrado,estado) VALUES (?,?,?,?,'vinculado')",[uid,vinculo,cal.id,cifrar(config.key,uid,vinculo,t.refresh_token)]);
     diagnostico("vinculado",uid,"concluido");return true;
    }catch(e){
     diagnostico("falha_oauth",uid,fase,e);
     if(cal?.id&&t?.access_token)await api(t.access_token,"calendars/"+encodeURIComponent(cal.id),"DELETE").catch(()=>{});
     if(t?.refresh_token)await revoke(t.refresh_token).catch(()=>{});
     return false;
    }
   });
   if(ok&&agendar)await solicitar(uid,false);
   return ok;
  },
  solicitar,
  async desvincular(uid){
   return trava(uid,async()=>{
    const row=await rowDe(uid);let ok=true;
    if(row){try{if(!ativo)throw Error("Sem configuração");await revoke(decifrar(config.key,row));}catch{ok=false;}}
    await banco.transacao(async tx=>{await tx.executar("DELETE FROM core_google_agenda_oauth WHERE usuario_id=?",[uid]);await tx.executar("DELETE FROM core_google_agenda WHERE usuario_id=?",[uid]);});
    return ok;
   });
  },
  sincronizar,
  async parar(){if(timer)clearInterval(timer);if(alteracaoTimer)clearTimeout(alteracaoTimer);stop.abort();if(alteracaoPendente)await alteracaoPendente.catch(()=>{});if(lote)await lote.catch(()=>{});await Promise.allSettled([...travas.values()]);}
 };
}
