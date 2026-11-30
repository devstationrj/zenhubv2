// Modo SFU exclusivo da demonstração local. Não usa credenciais corporativas.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
const reqLocal=createRequire(new URL("../../infra/meetings/package.json",import.meta.url));
const sdkFile=fileURLToPath(new URL("../../infra/meetings/node_modules/livekit-client/dist/livekit-client.umd.min.js",import.meta.url));
export function criarMidiaReuniao(config,env){
  if(config?.producao||env?.ZEN_MEET_SFU!=="1")return null;
  if(!existsSync(sdkFile))throw new Error("Execute npm install --prefix infra/meetings antes de ativar o SFU.");
  const {AccessToken,RoomServiceClient}=reqLocal("livekit-server-sdk");
  const api=new RoomServiceClient("http://127.0.0.1:7880","devkey","secret");
  const room=id=>"zen-demo-"+id;
  return {
    sdkFile,
    async criar(id,limite,segundos){await api.createRoom({name:room(id),maxParticipants:limite,emptyTimeout:segundos,departureTimeout:30});},
    async token(id,uid,nome){
      const at=new AccessToken("devkey","secret",{identity:String(uid),name:nome,ttl:"60s"});
      at.addGrant({roomJoin:true,room:room(id),canPublish:true,canSubscribe:true,canPublishData:false});
      return {url:"ws://127.0.0.1:7880",token:await at.toJwt()};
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
