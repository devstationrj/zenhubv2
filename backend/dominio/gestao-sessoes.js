// Identificadores públicos não são cookies, hashes de sessão ou tokens CSRF.
import { createHmac } from "node:crypto";
import { instanteParaBanco } from "./tempo.js";
const referencia=(segredo,id)=>createHmac("sha256",segredo).update("gestao-sessao:"+id).digest("base64url");
export async function listarSessoes(banco,config,usuarioId,atual){
  const rows=await banco.consultar("SELECT id_hash, dispositivo, criada_em, expira_em FROM sessoes WHERE usuario_id = ? AND expira_em > ? ORDER BY criada_em DESC",[usuarioId,instanteParaBanco(new Date())]);
  return rows.map(r=>({ref:referencia(config.segredo,r.id_hash),atual:r.id_hash===atual,dispositivo:r.dispositivo||"Dispositivo não identificado",criada_em:r.criada_em,expira_em:r.expira_em})).sort((a,b)=>Number(b.atual)-Number(a.atual));
}
// Serializa com login/MFA (que também bloqueiam auth_user antes de criar sessão).
async function bloquearConta(tx,id){
  return Number((await tx.executar("UPDATE auth_user SET versao_passe = versao_passe WHERE id = ?",[id])).alterados)>0;
}
async function invalidarCredenciais(tx,id){
  await tx.executar("UPDATE auth_user SET versao_passe = versao_passe + 1 WHERE id = ?",[id]);
  await tx.executar("DELETE FROM core_mfa_pending WHERE usuario_id = ?",[id]);
  await tx.executar("DELETE FROM core_dispositivo_confiavel WHERE usuario_id = ?",[id]);
}
// Preserva senha, segredo TOTP e códigos de recuperação; não bloqueia novos logins.
export async function revogarTodosAcessos(banco,id,exceto=null){
  return banco.transacao(async tx=>{
    if(!await bloquearConta(tx,id))return false;
    await invalidarCredenciais(tx,id);
    await tx.executar("DELETE FROM sessoes WHERE usuario_id = ? AND id_hash <> ?",[id,exceto??""]);
    return true;
  });
}
// Suspensão e reativação explícitas: repetições não alternam o estado.
export async function mudarEstadoDaConta(banco,id,ativo,autorId){
  return banco.transacao(async tx=>{
    const r=await tx.executar("UPDATE auth_user SET is_active = ? WHERE id = ? AND is_active = ?",[ativo,id,!ativo]);
    if(!Number(r.alterados))return false;
    await invalidarCredenciais(tx,id);
    await tx.executar("DELETE FROM sessoes WHERE usuario_id = ?",[id]);
    if(!ativo){
      const stamp=new Date().toISOString();
      const chamados=await tx.consultar("SELECT id FROM core_ti_chamado WHERE responsavel_id=? AND status IN ('triagem','em_atendimento','aguardando_usuario','resolvido')",[id]);
      for(const c of chamados){
        const liberado=await tx.executar("UPDATE core_ti_chamado SET responsavel_id=NULL,status=CASE WHEN status='resolvido' THEN status ELSE 'triagem' END,atualizado_em=? WHERE id=? AND responsavel_id=? AND status IN ('triagem','em_atendimento','aguardando_usuario','resolvido')",[stamp,c.id,id]);
        if(Number(liberado.alterados))await tx.inserir("core_ti_evento",{chamado_id:c.id,autor_id:autorId,mensagem:"Responsável teve o acesso suspenso. Atendimento devolvido à fila autorizada ou mantido aguardando confirmação da solução.",interno:1,criado_em:stamp});
      }
    }
    return true;
  });
}
export async function revogarSessoes(banco,config,usuarioId,atual,alvo){
  if(alvo!=="outras"&&!/^[A-Za-z0-9_-]{43}$/.test(alvo))return null;
  return banco.transacao(async tx=>{
    if(!await bloquearConta(tx,usuarioId))return null;
    const rows=await tx.consultar("SELECT id_hash FROM sessoes WHERE usuario_id = ? AND id_hash <> ? AND expira_em > ?",[usuarioId,atual,instanteParaBanco(new Date())]);
    const ids=rows.filter(r=>alvo==="outras"||referencia(config.segredo,r.id_hash)===alvo).map(r=>r.id_hash);
    if(alvo!=="outras"&&!ids.length)return null;
    // Revoga apenas sessões desta conta, nunca a atual, e invalida os passes
    // lembrados de todos os navegadores, inclusive os de sessões já encerradas.
    if(alvo==="outras")await tx.executar("DELETE FROM sessoes WHERE usuario_id = ? AND id_hash <> ?",[usuarioId,atual]);
    else await tx.executar("DELETE FROM sessoes WHERE usuario_id = ? AND id_hash = ? AND id_hash <> ?",[usuarioId,ids[0],atual]);
    await invalidarCredenciais(tx,usuarioId);
    return ids;
  });
}
