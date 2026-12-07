import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {configurarTurn,iceParaPresenca} from "../backend/web/meet-turn.js";
import {configurarSfu,criarAdaptadorSfu} from "../backend/web/meet-media.js";

test("TURN REST: credenciais isoladas e limitadas à duração P2P",()=>{
 const secret="fixture-not-production-secret-1234567890",now=1000000,id="11111111-1111-4111-8111-111111111111";
 const env={MEET_TURN_ENABLED:"1",MEET_TURN_URLS:"turn:relay.example.test:3478?transport=udp,turns:relay.example.test:443?transport=tcp",MEET_TURN_SECRET:secret};
 assert.equal(configurarTurn({}),null);
 for(const urls of ["https://relay.example.test","turn:bad;foo","turns:relay.example.test?transport=udp"])assert.throws(()=>configurarTurn({...env,MEET_TURN_URLS:urls}));
 assert.throws(()=>configurarTurn({...env,MEET_TURN_SECRET:"short"}));
 const config=configurarTurn(env),room={expira:now+7200000};
 const [ice]=iceParaPresenca(config,room,id,now);
 assert.equal(ice.username,"8800:"+id);
 assert.equal(ice.credential,createHmac("sha1",secret).update(ice.username).digest("base64"));
 assert.ok(!JSON.stringify(ice).includes(secret));
 assert.deepEqual(iceParaPresenca(null,room,id,now),[]);
 assert.throws(()=>iceParaPresenca(config,{expira:now},id,now));
});

test("SFU externo: configuração TLS e escopo dos tokens sem dependências reais",async()=>{
 const env={MEET_SFU_ENABLED:"1",MEET_SFU_URL:"wss://projeto-fixture.livekit.cloud",MEET_SFU_API_KEY:"API_KEY_TEST",MEET_SFU_API_SECRET:"fixture-not-production-secret-1234567890"};
 assert.equal(configurarSfu({}),null);
 for(const url of ["ws://projeto-fixture.livekit.cloud","wss://projeto-fixture.livekit.cloud.bad.test","wss://projeto-fixture.livekit.cloud/path","wss://user@projeto-fixture.livekit.cloud"])assert.throws(()=>configurarSfu({...env,MEET_SFU_URL:url}));
 const events=[];
 class RoomServiceClient{constructor(...args){events.push(["client",...args]);}async createRoom(options){events.push(["room",options]);}async deleteRoom(name){events.push(["delete",name]);}}
 class AccessToken{constructor(key,secret,options){events.push(["token",key,secret,options]);}addGrant(grant){events.push(["grant",grant]);}async toJwt(){return "fixture-token";}}
 const settings=configurarSfu(env),adapter=criarAdaptadorSfu(settings,{RoomServiceClient,AccessToken});
 await adapter.criar("a",7,7200);const result=await adapter.token("a",9,"Pessoa");await adapter.encerrar("a");
 assert.equal(result.url,env.MEET_SFU_URL);assert.equal(result.token,"fixture-token");
 assert.equal(events[1][1].maxParticipants,7);assert.equal(events[1][1].name,"zenhub-a");
 assert.deepEqual(events[2][3],{identity:"9",name:"Pessoa",ttl:"60s"});
 assert.deepEqual(events[3][1],{roomJoin:true,room:"zenhub-a",canPublish:true,canSubscribe:true,canPublishData:false});
 assert.deepEqual(events[4],["delete","zenhub-a"]);
});
