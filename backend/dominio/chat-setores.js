// Contato setorial privado e permanente. Nunca reutiliza o grupo interno da equipe.
import { SETORES } from "./corporativo.js";
import { agoraParaBanco } from "./tempo.js";

export async function fixadosSetoriais(banco,usuario,lista){
  const vinculos=await banco.consultar("SELECT setor,conversa_id FROM core_chat_setor WHERE usuario_id=?",[usuario.id]);
  const ativos=await banco.consultar("SELECT p.setor,u.id FROM core_corp_perfil p JOIN auth_user u ON u.id=p.usuario_id JOIN core_responsavel r ON r.usuario_id=u.id WHERE u.is_active=1 AND r.ativo=1 AND u.id<>?",[usuario.id]);
  return SETORES.map(s=>{
    const v=vinculos.find(x=>x.setor===s.id),c=v&&lista.find(x=>x.id===v.conversa_id);
    return {id:s.id,nome:s.nome,iniciais:s.nome.split(/\s+/).map(x=>x[0]).slice(0,2).join(""),conversa_id:c?.id??null,nao_lidas:c?.nao_lidas??0,ultima:c?.ultima??null,disponivel:!!c||ativos.some(x=>x.setor===s.id)};
  });
}

export async function abrirContatoSetorial(banco,usuario,setorId){
  const setor=SETORES.find(s=>s.id===setorId);
  if(!setor)return {erro:"Setor inexistente.",status:404};
  const existente=()=>banco.um("SELECT conversa_id FROM core_chat_setor WHERE usuario_id=? AND setor=?",[usuario.id,setor.id]);
  const antes=await existente();
  if(antes)return {id:antes.conversa_id};
  try{
    return await banco.transacao(async tx=>{
      const ja=await tx.um("SELECT conversa_id FROM core_chat_setor WHERE usuario_id=? AND setor=?",[usuario.id,setor.id]);
      if(ja)return {id:ja.conversa_id};
      const pessoa=await tx.um("SELECT id,nome,usuario_id FROM core_responsavel WHERE usuario_id=? AND ativo=1",[usuario.id]);
      if(!pessoa)return {erro:"Complete seu perfil antes de contatar um setor.",status:409};
      const membros=await tx.consultar("SELECT r.id,r.usuario_id FROM core_corp_perfil p JOIN auth_user u ON u.id=p.usuario_id JOIN core_responsavel r ON r.usuario_id=u.id WHERE p.setor=? AND u.is_active=1 AND r.ativo=1 AND u.id<>?",[setor.id,usuario.id]);
      if(!membros.length)return {erro:"Nenhum outro colaborador ativo neste setor.",status:409};
      const agora=agoraParaBanco(),nome=("Contato · "+setor.nome+" · "+pessoa.nome).slice(0,80);
      const id=await tx.inserir("core_conversa",{tipo:"grupo",nome,equipe_id:null,atualizado_em:agora,criado_por_id:usuario.id,criada_em:agora,encerrada_em:null,encerra_em:null});
      const ids=new Set();
      for(const p of [pessoa,...membros]){
        if(ids.has(p.id))continue;ids.add(p.id);
        await tx.inserir("core_conversapessoa",{conversa_id:id,pessoa_id:p.id,usuario_id:p.usuario_id,entrou_em:agora,saiu_em:null},{retorno:null});
      }
      await tx.executar("INSERT INTO core_chat_setor(usuario_id,setor,conversa_id) VALUES (?,?,?)",[usuario.id,setor.id,id]);
      return {id};
    });
  }catch(err){
    // Se outra requisição criou o mesmo vínculo, a restrição única desfaz a
    // transação concorrente inteira; devolvemos a conversa vencedora.
    const vencedor=await existente();if(vencedor)return {id:vencedor.conversa_id};throw err;
  }
}
export const vinculoSetorial=(banco,id)=>banco.um("SELECT usuario_id,setor FROM core_chat_setor WHERE conversa_id=?",[id]);
