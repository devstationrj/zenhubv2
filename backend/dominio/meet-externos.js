// Identidade temporária somente de reunião. Nunca cria auth_user nem altera req.usuario.
import { randomBytes,randomInt,createHash } from "node:crypto";
const hash=t=>typeof t==="string"&&/^[A-Za-z0-9_-]{43}$/.test(t)?createHash("sha256").update(t).digest("hex"):null;
export const modoExterno=v=>["manual","auto"].includes(v)?v:null;
export function criarConviteExterno(){const token=randomBytes(32).toString("base64url");return {token,hash:hash(token)};}
export const hashConviteExterno=hash;
export function criarLobby(){
  const convidados=new Map();
  function limpar(agora=Date.now()){
    for(const [chave,g] of convidados)if(g.expira<=agora)convidados.delete(chave);
  }
  function obter(sala,sessao,agora=Date.now()){
    limpar(agora);return convidados.get(sala+":"+sessao)||null;
  }
  return {
    obter,
    solicitar({sala,sessao,nome,empresa,expira,tokenHash,modo},agora=Date.now()){
      limpar(agora);
      if(!sessao||!hashValido(tokenHash)||!modoExterno(modo)||expira<=agora)return null;
      const chave=sala+":"+sessao,anterior=convidados.get(chave);
      if(anterior&&anterior.tokenHash===tokenHash)return anterior;
      const n=typeof nome==="string"?nome.trim().replace(/\s+/g," ").slice(0,80):"";
      if(n.length<3||convidados.size>=500||[...convidados.values()].filter(g=>g.sala===sala).length>=100)return null;
      let id;do{id=-randomInt(1,2**40);}while([...convidados.values()].some(g=>g.id===id));
      const g={id,sala,nome:n,empresa:typeof empresa==="string"?empresa.trim().slice(0,80):"",expira,tokenHash,status:modo==="auto"?"aceito":"espera",solicitado:agora};
      convidados.set(chave,g);return g;
    },
    listar(sala,tokenHash,agora=Date.now()){
      limpar(agora);return [...convidados.values()].filter(g=>g.sala===sala&&g.tokenHash===tokenHash).map(({id,nome,empresa,status,ingressou})=>({id,nome,empresa,status,ingressou:!!ingressou}));
    },
    decidir(sala,tokenHash,id,acao,agora=Date.now()){
      limpar(agora);
      if(!["aceito","recusado"].includes(acao))return false;
      const g=[...convidados.values()].find(g=>g.sala===sala&&g.tokenHash===tokenHash&&g.id===id);
      if(!g||g.status!=="espera")return false;g.status=acao;return true;
    },
    revogar(sala,tokenHash,id,agora=Date.now()){
      limpar(agora);
      const g=[...convidados.values()].find(g=>g.sala===sala&&g.tokenHash===tokenHash&&g.id===id);
      if(!g)return false;g.status="recusado";return true;
    },
    invalidar(sala){for(const [k,g] of convidados)if(g.sala===sala){g.status="recusado";convidados.delete(k);}}
  };
}
const hashValido=s=>typeof s==="string"&&/^[0-9a-f]{64}$/.test(s);
