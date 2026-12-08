// Adaptador SFU local ou externo, habilitado explicitamente.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
const reqLocal=createRequire(new URL("../../infra/meetings/package.json",import.meta.url));
const sdkFile=fileURLToPath(new URL("../../infra/meetings/node_modules/livekit-client/dist/livekit-client.umd.min.js",import.meta.url));
export function configurarSfu(env={}){
  if(env.MEET_SFU_ENABLED!=="1")return null;
  const endpoint=String(env.MEET_SFU_URL||"").trim(),key=String(env.MEET_SFU_API_KEY||""),secret=String(env.MEET_SFU_API_SECRET||"");
  let url;try{url=new URL(endpoint);}catch{throw Error("Endpoint SFU inválido.");}
  if(url.protocol!=="wss:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash||!url.hostname.endsWith(".livekit.cloud")||!/^[-A-Za-z0-9_]{6,128}$/.test(key)||secret.length<32||secret.length>256||/exemplo|changeme|insegura/i.test(secret))throw Error("Configuração SFU externa inválida.");
  return {url:url.origin,http:"https://"+url.host,key,secret,prefix:"zenhub-"};
}
export function criarMidiaReuniao(config,env){
  const externa=config?.meetSfu;
  if(!externa&&(config?.producao||env?.ZEN_MEET_SFU!=="1"))return null;
  if(!existsSync(sdkFile))throw new Error("Instale as dependências de infra/meetings antes de ativar o SFU.");
  const {AccessToken,RoomServiceClient}=reqLocal("livekit-server-sdk");
  const settings=externa||{url:"ws://127.0.0.1:7880",http:"http://127.0.0.1:7880",key:"devkey",secret:"secret",prefix:"zen-demo-"};
  return criarAdaptadorSfu(settings,{AccessToken,RoomServiceClient});
}
export function criarAdaptadorSfu(settings,{AccessToken,RoomServiceClient}){
  const api=new RoomServiceClient(settings.http,settings.key,settings.secret);
  const room=id=>settings.prefix+id;
  return {
    sdkFile,
    origins:[settings.url,settings.http],
    async criar(id,limite,segundos){await api.createRoom({name:room(id),maxParticipants:limite,emptyTimeout:segundos,departureTimeout:30});},
    async token(id,uid,nome){
      const at=new AccessToken(settings.key,settings.secret,{identity:String(uid),name:nome,ttl:"60s"});
      at.addGrant({roomJoin:true,room:room(id),canPublish:true,canSubscribe:true,canPublishData:false});
      return {url:settings.url,token:await at.toJwt()};
    },
    async silenciar(id,ids){
      const ps=await api.listParticipants(room(id));
      const tarefas=ps.filter(p=>ids.includes(Number(p.identity))).flatMap(p=>p.tracks.filter(t=>t.source===2||t.source==="MICROPHONE").map(t=>api.mutePublishedTrack(room(id),p.identity,t.sid,true)));
      await Promise.all(tarefas);
    },
    async retirar(id,uid){await api.removeParticipant(room(id),String(uid));},
    async encerrar(id){await api.deleteRoom(room(id));}
  };
}
