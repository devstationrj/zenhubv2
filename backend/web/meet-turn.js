// Credenciais temporárias do protocolo TURN REST (coturn).
import {createHmac} from "node:crypto";
export function configurarTurn(env={}){
 if(env.MEET_TURN_ENABLED!=="1")return null;
 const urls=String(env.MEET_TURN_URLS||"").split(",").map(x=>x.trim()).filter(Boolean);
 const secret=String(env.MEET_TURN_SECRET||"");
 const valid=url=>/^(?:turn:[a-z0-9.-]+(?::[0-9]{1,5})?(?:\?transport=(?:udp|tcp))?|turns:[a-z0-9.-]+(?::[0-9]{1,5})?(?:\?transport=tcp)?)$/i.test(url)&&!/[\s;]/.test(url);
 if(!urls.length||urls.length>4||!urls.every(valid)||secret.length<32||secret.length>256||/exemplo|changeme|insegura/i.test(secret))throw Error("Configuração TURN inválida.");
 return {urls:[...new Set(urls)],secret};
}
// Salas mesh expiram em 2h. A margem de 10 min evita expirar credencial
// durante a reunião; não é uma credencial permanente nem revogável por sessão.
export function iceParaPresenca(turn,r,instancia,now=Date.now()){
 if(!turn)return [];
 if(!Number.isFinite(r.expira)||r.expira<=now||typeof instancia!=="string"||!/^[0-9a-f-]{36}$/.test(instancia))throw Error("Presença inválida.");
 const expires=Math.ceil(Math.min(r.expira,now+7200000)/1000)+600;
 const username=expires+":"+instancia;
 const credential=createHmac("sha1",turn.secret).update(username).digest("base64");
 return [{urls:turn.urls.slice(),username,credential}];
}
