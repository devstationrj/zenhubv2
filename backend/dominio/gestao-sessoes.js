// Identificadores públicos não são cookies, hashes de sessão ou tokens CSRF.
import { createHmac } from "node:crypto";
import { instanteParaBanco } from "./tempo.js";
const referencia=(segredo,id)=>createHmac("sha256",segredo).update("gestao-sessao:"+id).digest("base64url");
export async function listarSessoes(banco,config,usuarioId,atual){
  const rows=await banco.consultar("SELECT id_hash, dispositivo, criada_em, expira_em FROM sessoes WHERE usuario_id = ? AND expira_em > ? ORDER BY criada_em DESC",[usuarioId,instanteParaBanco(new Date())]);
  return rows.map(r=>({ref:referencia(config.segredo,r.id_hash),atual:r.id_hash===atual,dispositivo:r.dispositivo||"Dispositivo não identificado",criada_em:r.criada_em,expira_em:r.expira_em})).sort((a,b)=>Number(b.atual)-Number(a.atual));
}
export async function revogarSessoes(banco,config,usuarioId,atual,alvo){
  if(alvo!=="outras"&&!/^[A-Za-z0-9_-]{43}$/.test(alvo))return null;
  return banco.transacao(async tx=>{
    const rows=await tx.consultar("SELECT id_hash FROM sessoes WHERE usuario_id = ? AND id_hash <> ? AND expira_em > ?",[usuarioId,atual,instanteParaBanco(new Date())]);
    const ids=rows.filter(r=>alvo==="outras"||referencia(config.segredo,r.id_hash)===alvo).map(r=>r.id_hash);
    if(alvo!=="outras"&&!ids.length)return null;
    // Revoga apenas sessões desta conta, nunca a atual, e invalida os passes
    // lembrados de todos os navegadores, inclusive os de sessões já encerradas.
    if(alvo==="outras")await tx.executar("DELETE FROM sessoes WHERE usuario_id = ? AND id_hash <> ?",[usuarioId,atual]);
    else await tx.executar("DELETE FROM sessoes WHERE usuario_id = ? AND id_hash = ? AND id_hash <> ?",[usuarioId,ids[0],atual]);
    await tx.executar("UPDATE auth_user SET versao_passe = versao_passe + 1 WHERE id = ?",[usuarioId]);
    return ids;
  });
}
