import { abrirSegredo,cifrarSegredo,gerarSegredo,base32,verificarTotp,gerarRecuperacao,hashRecuperacao,provaSenha } from "./mfa.js";
import { reconhecerDispositivo } from "./dispositivos-confiaveis.js";
import { criarSessao } from "./contas.js";
const TTL=5*60000, BLOQUEIO=15*60000;
const carregar=(tx,id)=>tx.um("SELECT id,password,is_active,senha_provisoria,versao_passe,mfa_secret,mfa_last_step,mfa_fail,mfa_lock_until FROM auth_user WHERE id=?",[id]);
async function bloquearConta(tx,id){
  const r=await tx.executar("UPDATE auth_user SET mfa_fail=mfa_fail WHERE id=? AND is_active=?",[id,true]);
  return Number(r.alterados)>0?carregar(tx,id):null;
}
export async function criarDesafio(banco,chave,sessao,conta,tipo,destino="",agora=Date.now()){
  if(!["login","ativar"].includes(tipo)||!chave||!sessao||!conta?.is_active||conta.senha_provisoria&&tipo==="ativar")return false;
  return banco.transacao(async tx=>{
    const atual=await bloquearConta(tx,conta.id);
    if(!atual||provaSenha(atual,chave)!==provaSenha(conta,chave)||Number(atual.mfa_lock_until)>agora)return false;
    const s=await tx.um("SELECT usuario_id FROM sessoes WHERE id_hash=?",[sessao.idHash]);
    if(!s||(tipo==="login"?(s.usuario_id!=null||!atual.mfa_secret):(Number(s.usuario_id)!==Number(conta.id)||atual.mfa_secret)))return false;
    const segredo=tipo==="ativar"?cifrarSegredo(gerarSegredo(),chave,atual.id):null;
    await tx.executar("DELETE FROM core_mfa_pending WHERE sessao_id=?",[sessao.idHash]);
    await tx.inserir("core_mfa_pending",{sessao_id:sessao.idHash,usuario_id:atual.id,tipo,prova:provaSenha(atual,chave),segredo,expira:agora+TTL,tentativas:0,destino},{retorno:null});
    return true;
  });
}
export async function desafioAtivo(banco,chave,sessao,tipo,agora=Date.now()){
  if(!chave||!sessao)return null;
  const p=await banco.um("SELECT * FROM core_mfa_pending WHERE sessao_id=? AND tipo=? AND expira>? AND tentativas<5",[sessao.idHash,tipo,agora]);
  if(!p)return null;
  const c=await carregar(banco,p.usuario_id);
  if(!c?.is_active||provaSenha(c,chave)!==p.prova||Number(c.mfa_lock_until)>agora)return null;
  if(tipo==="ativar"&&(Number(sessao.usuarioId)!==Number(c.id)||c.mfa_secret))return null;
  if(tipo==="login"&&(sessao.usuarioId!=null||!c.mfa_secret))return null;
  if(tipo==="trocar"&&(Number(sessao.usuarioId)!==Number(c.id)||!c.mfa_secret||c.senha_provisoria))return null;
  return tipo==="ativar"||tipo==="trocar"?{segredo:base32(abrirSegredo(p.segredo,chave,c.id))}:{ativo:true};
}
async function falha(tx,c,agora){
  const anteriores=Number(c.mfa_lock_until)>0&&Number(c.mfa_lock_until)<=agora?0:Number(c.mfa_fail);
  const n=anteriores+1;
  await tx.executar("UPDATE auth_user SET mfa_fail=?,mfa_lock_until=? WHERE id=?",[n,n>=5?agora+BLOQUEIO:0,c.id]);
}
export async function concluirDesafio(banco,config,sessao,tipo,codigo,dispositivo="",agora=Date.now(),reconhecimento=null){
  const chave=config.mfaKey;if(!chave||!sessao)return null;
  return banco.transacao(async tx=>{
    const p=await tx.um("SELECT * FROM core_mfa_pending WHERE sessao_id=? AND tipo=? AND expira>? AND tentativas<5",[sessao.idHash,tipo,agora]);
    if(!p)return null;
    const c=await bloquearConta(tx,p.usuario_id);
    if(!c||provaSenha(c,chave)!==p.prova||Number(c.mfa_lock_until)>agora)return null;
    const vigente=await tx.um("SELECT * FROM core_mfa_pending WHERE sessao_id=?",[sessao.idHash]);
    if(!vigente||vigente.tipo!==p.tipo||vigente.prova!==p.prova||String(vigente.expira)!==String(p.expira)||vigente.segredo!==p.segredo)return null;
    const tentativa=await tx.executar("UPDATE core_mfa_pending SET tentativas=tentativas+1 WHERE sessao_id=? AND tipo=? AND prova=? AND tentativas<5 AND expira>?",[sessao.idHash,tipo,p.prova,agora]);
    if(!Number(tentativa.alterados))return null;
    if(tipo==="ativar"&&(Number(sessao.usuarioId)!==Number(c.id)||c.mfa_secret||c.senha_provisoria))return null;
    if(tipo==="login"&&(sessao.usuarioId!=null||!c.mfa_secret))return null;
    if(tipo==="trocar"&&(Number(sessao.usuarioId)!==Number(c.id)||!c.mfa_secret||c.senha_provisoria))return null;
    const configuracao=tipo==="ativar"||tipo==="trocar";
    const passo=verificarTotp(abrirSegredo(configuracao?p.segredo:c.mfa_secret,chave,c.id),codigo,configuracao?-1:c.mfa_last_step,agora);
    let recuperado=false;
    if(passo===null&&tipo==="login"){
      const h=hashRecuperacao(codigo);
      if(h){const r=await tx.executar("DELETE FROM core_mfa_recovery WHERE usuario_id=? AND codigo_hash=?",[c.id,h]);recuperado=Number(r.alterados)===1;}
    }
    if(passo===null&&!recuperado){await falha(tx,c,agora);return null;}
    await tx.executar("DELETE FROM core_mfa_pending WHERE sessao_id=?",[sessao.idHash]);
    if(configuracao){
      const codigos=gerarRecuperacao();
      await tx.executar("UPDATE auth_user SET mfa_secret=?,mfa_last_step=?,mfa_fail=0,mfa_lock_until=0,versao_passe=versao_passe+1 WHERE id=?",[p.segredo,passo,c.id]);
      await tx.executar("DELETE FROM core_mfa_recovery WHERE usuario_id=?",[c.id]);
      for(const codigo of codigos)await tx.inserir("core_mfa_recovery",{usuario_id:c.id,codigo_hash:hashRecuperacao(codigo)},{retorno:null});
      await tx.executar("DELETE FROM sessoes WHERE usuario_id=? AND id_hash<>?",[c.id,sessao.idHash]);
      return {codigos,usuarioId:c.id};
    }
    await tx.executar("UPDATE auth_user SET mfa_last_step=?,mfa_fail=0,mfa_lock_until=0 WHERE id=?",[passo===null?c.mfa_last_step:passo,c.id]);
    await tx.executar("DELETE FROM sessoes WHERE id_hash=?",[sessao.idHash]);
    const nova=await criarSessao(tx,config,c.id,dispositivo);
    const reconhecido=reconhecimento&&!recuperado?await reconhecerDispositivo(tx,config,c,reconhecimento.token,reconhecimento.optar,dispositivo,agora):{reconhecido:false};
    return {nova,usuarioId:c.id,destino:p.destino,recuperado,...reconhecido};
  });
}

export async function criarSessaoSemMfa(banco,config,sessao,conta,dispositivo){
  return banco.transacao(async tx=>{
    const c=await bloquearConta(tx,conta.id);
    if(!c||c.mfa_secret||c.password!==conta.password||Number(c.versao_passe)!==Number(conta.versao_passe))return null;
    if(sessao)await tx.executar("DELETE FROM sessoes WHERE id_hash=?",[sessao.idHash]);
    return criarSessao(tx,config,c.id,dispositivo);
  });
}

export async function renovarRecuperacao(banco,config,sessao,conta,codigo,agora=Date.now()){
  if(!config.mfaKey||!sessao||Number(sessao.usuarioId)!==Number(conta.id))return null;
  return banco.transacao(async tx=>{
    const c=await bloquearConta(tx,conta.id);
    if(!c||!c.mfa_secret||provaSenha(c,config.mfaKey)!==provaSenha(conta,config.mfaKey)||Number(c.mfa_lock_until)>agora)return null;
    const atual=await tx.um("SELECT usuario_id FROM sessoes WHERE id_hash=? AND usuario_id=?",[sessao.idHash,c.id]);
    if(!atual)return null;
    const passo=verificarTotp(abrirSegredo(c.mfa_secret,config.mfaKey,c.id),codigo,c.mfa_last_step,agora);
    let recuperado=false;
    if(passo===null){
      const h=hashRecuperacao(codigo);
      if(h)recuperado=Number((await tx.executar("DELETE FROM core_mfa_recovery WHERE usuario_id=? AND codigo_hash=?",[c.id,h])).alterados)===1;
    }
    if(passo===null&&!recuperado){await falha(tx,c,agora);return null;}
    const codigos=gerarRecuperacao();
    await tx.executar("DELETE FROM core_mfa_recovery WHERE usuario_id=?",[c.id]);
    for(const codigo of codigos)await tx.inserir("core_mfa_recovery",{usuario_id:c.id,codigo_hash:hashRecuperacao(codigo)},{retorno:null});
    await tx.executar("UPDATE auth_user SET mfa_last_step=?,mfa_fail=0,mfa_lock_until=0,versao_passe=versao_passe+1 WHERE id=?",[passo===null?c.mfa_last_step:passo,c.id]);
    await tx.executar("DELETE FROM sessoes WHERE usuario_id=? AND id_hash<>?",[c.id,sessao.idHash]);
    return {codigos,usuarioId:c.id};
  });
}

export async function iniciarTrocaAutenticador(banco,config,sessao,conta,codigo,agora=Date.now()){
  const chave=config.mfaKey;
  if(!chave||!sessao||Number(sessao.usuarioId)!==Number(conta.id))return false;
  return banco.transacao(async tx=>{
    const c=await bloquearConta(tx,conta.id);
    if(!c||!c.mfa_secret||c.senha_provisoria||provaSenha(c,chave)!==provaSenha(conta,chave)||Number(c.mfa_lock_until)>agora)return false;
    if(!await tx.um("SELECT usuario_id FROM sessoes WHERE id_hash=? AND usuario_id=?",[sessao.idHash,c.id]))return false;
    const passo=verificarTotp(abrirSegredo(c.mfa_secret,chave,c.id),codigo,c.mfa_last_step,agora);
    let recuperado=false;
    if(passo===null){
      const h=hashRecuperacao(codigo);
      if(h)recuperado=Number((await tx.executar("DELETE FROM core_mfa_recovery WHERE usuario_id=? AND codigo_hash=?",[c.id,h])).alterados)===1;
    }
    if(passo===null&&!recuperado){await falha(tx,c,agora);return false;}
    await tx.executar("UPDATE auth_user SET mfa_last_step=?,mfa_fail=0,mfa_lock_until=0 WHERE id=?",[passo===null?c.mfa_last_step:passo,c.id]);
    await tx.executar("DELETE FROM core_mfa_pending WHERE sessao_id=?",[sessao.idHash]);
    await tx.inserir("core_mfa_pending",{sessao_id:sessao.idHash,usuario_id:c.id,tipo:"trocar",prova:provaSenha(c,chave),segredo:cifrarSegredo(gerarSegredo(),chave,c.id),expira:agora+TTL,tentativas:0,destino:""},{retorno:null});
    return true;
  });
}
