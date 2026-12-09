// Google Calendar: conexão individual, sem leitura de calendários pessoais.
import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv } from "node:crypto";
import { carregarUsuario } from "../dominio/contas.js";
import { alcanceDaAgenda, filtroDaAgenda } from "../dominio/agenda.js";
import { abasDaConta, abasLiberadas, veAba } from "../dominio/configuracao.js";
import { perfilCorporativo, pleno } from "../dominio/corporativo.js";
import { hojeNoFuso, somarDias } from "../dominio/tempo.js";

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
export function criarGoogleAgenda({banco,config,fuso="America/Sao_Paulo",agendar=true}){
 const ativo=Boolean(config),travas=new Map(),stop=new AbortController();
 let lote=null,timer=null;
 const trava=(uid,fn)=>{
  const anterior=travas.get(uid)||Promise.resolve();
  const p=anterior.catch(()=>{}).then(fn);travas.set(uid,p);
  p.finally(()=>{if(travas.get(uid)===p)travas.delete(uid);}).catch(()=>{});
  return p;
 };
 const chamada=async(url,op={})=>{
  const r=await fetch(url,{...op,redirect:"error",signal:AbortSignal.any([stop.signal,AbortSignal.timeout(12000)])});
  const dados=r.status===204?{}:await r.json().catch(()=>({}));
  if(!r.ok)throw new GoogleErro(r.status,typeof dados.error==="string"?dados.error:"");
  return dados;
 };
 const token=body=>chamada(TOKEN,{method:"POST",body:new URLSearchParams({...body,client_id:config.clientId,client_secret:config.clientSecret})});
 const api=(access,route,method="GET",body)=>chamada(API+route,{method,headers:{Authorization:"Bearer "+access,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const revoke=async(refresh)=>chamada("https://oauth2.googleapis.com/revoke",{method:"POST",body:new URLSearchParams({token:refresh})});
 const rowDe=uid=>banco.um("SELECT * FROM core_google_agenda WHERE usuario_id=?",[uid]);
 const endpoint=row=>"calendars/"+encodeURIComponent(row.calendar_id)+"/events";
 async function acesso(uid){
  const u=await carregarUsuario(banco,uid);
  if(!u?.is_active||u.senha_provisoria)return null;
  const globais=await abasLiberadas(banco),abas=await abasDaConta(banco,u,globais),corp=await perfilCorporativo(banco,uid);
  if(!(corp&&(corp.setor||pleno(corp)))&&!veAba(u,"agenda",abas))return null;
  return u;
 }
 async function desejados(uid,mapa){
  const u=await acesso(uid);if(!u)return new Map();
  // Não exportar o acesso administrativo a calendários de setores alheios.
  const alcance={...alcanceDaAgenda(u),todasAsEquipes:false};
  const f=filtroDaAgenda(alcance),hoje=hojeNoFuso(fuso),limite=somarDias(hoje,365),agora=Date.now(),out=new Map();
  const itens=await banco.consultar("SELECT i.id,i.titulo,i.data,i.hora FROM core_itemagenda i WHERE "+f.sql,f.parametros);
  for(const i of itens){
   const origem="agenda:"+i.id,data=String(i.data).slice(0,10);
   if(!mapa.has(origem)&&(data<hoje||data>limite))continue;
   let start,end;
   if(i.hora){const ms=Date.parse(data+"T"+String(i.hora).slice(0,5)+":00-03:00");if(!Number.isFinite(ms))continue;start={dateTime:new Date(ms).toISOString(),timeZone:fuso};end={dateTime:new Date(ms+3600000).toISOString(),timeZone:fuso};}
   else {start={date:data};end={date:somarDias(data,1)};}
   out.set(origem,{summary:i.titulo,start,end,visibility:"private"});
  }
  const reunioes=await banco.consultar("SELECT a.id,a.titulo,a.inicio,a.fim,a.encerrada FROM core_meet_agenda a JOIN core_meet_convite c ON c.reuniao_id=a.id WHERE c.usuario_id=?",[uid]);
  for(const r of reunioes){
   const origem="reuniao:"+r.id,inicio=Number(r.inicio),fim=Number(r.fim);
   if(!Number.isFinite(inicio)||!Number.isFinite(fim)||fim<=inicio)continue;
   if(!mapa.has(origem)&&(Number(r.encerrada)||fim<agora||inicio>agora+365*86400000))continue;
   if(Number(r.encerrada)&&fim>agora)continue;
   out.set(origem,{summary:r.titulo,start:{dateTime:new Date(inicio).toISOString(),timeZone:fuso},end:{dateTime:new Date(fim).toISOString(),timeZone:fuso},visibility:"private"});
  }
  return out;
 }
 async function sincronizar(uid){
  if(!ativo||stop.signal.aborted)return false;
  return trava(uid,async()=>{
   const row=await rowDe(uid);if(!row||row.estado==="reconectar")return false;
   await banco.executar("UPDATE core_google_agenda SET tentativa=?,estado='sincronizando' WHERE usuario_id=?",[Date.now(),uid]);
   try{
    const t=await token({grant_type:"refresh_token",refresh_token:decifrar(config.key,row)});
    if(!t.access_token)throw new GoogleErro(401,"invalid_grant");
    if(t.refresh_token)await banco.executar("UPDATE core_google_agenda SET refresh_cifrado=? WHERE usuario_id=?",[cifrar(config.key,uid,row.vinculo,t.refresh_token),uid]);
    const existentes=await banco.consultar("SELECT * FROM core_google_agenda_evento WHERE usuario_id=?",[uid]),mapa=new Map(existentes.map(x=>[x.origem,x]));
    const destino=await desejados(uid,mapa);
    const remocoes=existentes.filter(x=>!destino.has(x.origem));
    const mudancas=[...destino].filter(([k,v])=>mapa.get(k)?.hash!==hash(JSON.stringify(v)));
    let feito=0,total=remocoes.length+mudancas.length;
    const base=endpoint(row);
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
    await banco.executar("UPDATE core_google_agenda SET estado='vinculado',sucesso=?,pendentes=? WHERE usuario_id=?",[Date.now(),total-feito,uid]);return true;
   }catch(e){
    const estado=e.codigo==="invalid_grant"||e.status===401||e.status===403?"reconectar":"erro";
    await banco.executar("UPDATE core_google_agenda SET estado=? WHERE usuario_id=?",[estado,uid]);return false;
   }
  });
 }
 async function tick(){
  if(lote||stop.signal.aborted||!ativo)return;
  lote=(async()=>{
   await banco.executar("DELETE FROM core_google_agenda_oauth WHERE expira<?",[Date.now()]);
   const contas=await banco.consultar("SELECT usuario_id FROM core_google_agenda WHERE estado<>'reconectar' AND tentativa<? ORDER BY tentativa,usuario_id LIMIT 5",[Date.now()-60000]);
   await Promise.allSettled(contas.map(c=>sincronizar(c.usuario_id)));
  })();
  try{await lote;}catch{/* Banco ou API indisponível: próxima rodada tenta de novo, sem registrar dados privados. */}finally{lote=null;}
 }
 if(ativo&&agendar){timer=setInterval(()=>{void tick();},30000);timer.unref?.();}
 return {ativo,
  async estado(uid){
   const r=await banco.um("SELECT estado,sucesso,pendentes FROM core_google_agenda WHERE usuario_id=?",[uid]);
   return r?{estado:r.estado,pendentes:Number(r.pendentes),ultimo:Number(r.sucesso)?new Date(Number(r.sucesso)).toLocaleString("pt-BR",{timeZone:fuso}):null}:null;
  },
  async autorizar(uid,sessao){
   if(!ativo)return null;
   return trava(uid,async()=>{
    if(await rowDe(uid))return null;
    const state=segredo(),verifier=segredo();
    await banco.transacao(async tx=>{await tx.executar("DELETE FROM core_google_agenda_oauth WHERE usuario_id=?",[uid]);await tx.executar("INSERT INTO core_google_agenda_oauth(usuario_id,sessao_hash,state_hash,verifier,expira) VALUES (?,?,?,?,?)",[uid,sessao,hash(state),verifier,Date.now()+600000]);});
    const u=new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirect,response_type:"code",scope:SCOPE,access_type:"offline",prompt:"consent select_account",state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"}).toString();
    return u.toString();
   });
  },
  async concluir(uid,sessao,query){
   if(!ativo||typeof query.state!=="string"||query.state.length>200)return false;
   return trava(uid,async()=>{
    const s=await banco.um("SELECT * FROM core_google_agenda_oauth WHERE usuario_id=? AND sessao_hash=? AND state_hash=? AND expira>=?",[uid,sessao,hash(query.state),Date.now()]);
    if(!s)return false;
    const removido=await banco.executar("DELETE FROM core_google_agenda_oauth WHERE usuario_id=? AND sessao_hash=? AND state_hash=?",[uid,sessao,s.state_hash]);
    if(removido.alterados!==1||typeof query.code!=="string"||query.code.length>4096||await rowDe(uid))return false;
    let t,cal;
    try{
     t=await token({grant_type:"authorization_code",code:query.code,redirect_uri:config.redirect,code_verifier:s.verifier});
     if(!t.refresh_token||!t.access_token||!String(t.scope||"").split(" ").includes(SCOPE))throw Error("Consentimento incompleto");
     if(!await acesso(uid))throw Error("Acesso indisponível");
     cal=await api(t.access_token,"calendars","POST",{summary:"Zen Plus",timeZone:fuso,description:"Compromissos sincronizados pelo Zen Plus."});
     if(typeof cal.id!=="string"||!cal.id||cal.id.length>512)throw Error("Calendário inválido");
     const vinculo=randomUUID();
     await banco.executar("INSERT INTO core_google_agenda(usuario_id,vinculo,calendar_id,refresh_cifrado,estado) VALUES (?,?,?,?,'vinculado')",[uid,vinculo,cal.id,cifrar(config.key,uid,vinculo,t.refresh_token)]);
     return true;
    }catch{
     if(cal?.id&&t?.access_token)await api(t.access_token,"calendars/"+encodeURIComponent(cal.id),"DELETE").catch(()=>{});
     if(t?.refresh_token)await revoke(t.refresh_token).catch(()=>{});
     return false;
    }
   });
  },
  async solicitar(uid){await banco.executar("UPDATE core_google_agenda SET tentativa=0 WHERE usuario_id=? AND estado<>'reconectar'",[uid]);},
  async desvincular(uid){
   return trava(uid,async()=>{
    const row=await rowDe(uid);let ok=true;
    if(row){try{if(!ativo)throw Error("Sem configuração");await revoke(decifrar(config.key,row));}catch{ok=false;}}
    await banco.transacao(async tx=>{await tx.executar("DELETE FROM core_google_agenda_oauth WHERE usuario_id=?",[uid]);await tx.executar("DELETE FROM core_google_agenda WHERE usuario_id=?",[uid]);});
    return ok;
   });
  },
  sincronizar,
  async parar(){if(timer)clearInterval(timer);stop.abort();if(lote)await lote.catch(()=>{});await Promise.allSettled([...travas.values()]);}
 };
}
