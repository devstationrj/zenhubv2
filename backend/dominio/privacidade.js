// Inventário limitado à identidade autenticada; nunca exporta conteúdo de terceiros,
// chaves, hashes, tokens, endereços de push ou caminhos internos de arquivos.
export async function dadosProprios(banco,id){
  if(!Number.isSafeInteger(Number(id))||Number(id)<=0)return null;
  const conta=await banco.um("SELECT username,email,first_name,last_name,date_joined,last_login,is_active FROM auth_user WHERE id=?",[id]);
  if(!conta||!conta.is_active)return null;
  const perfil=await banco.um("SELECT nome,area,bio,CASE WHEN foto IS NOT NULL AND foto <> '' THEN 1 ELSE 0 END AS tem_foto FROM core_responsavel WHERE usuario_id=?",[id]);
  const aniversario=await banco.um("SELECT dia,mes,compartilhar FROM core_perfil_aniversario WHERE usuario_id=?",[id]);
  const google=await banco.um("SELECT usuario_id FROM core_google_agenda WHERE usuario_id=?",[id]);
  const apple=await banco.um("SELECT usuario_id FROM core_apple_agenda WHERE usuario_id=?",[id]);
  const contar=async sql=>Number((await banco.um(sql,[id])).n);
  return {
    versao:1,gerado_em:new Date().toISOString(),
    conta:{usuario:conta.username,email:conta.email,nome:conta.first_name,sobrenome:conta.last_name,cadastro:conta.date_joined,ultimo_login:conta.last_login},
    perfil:perfil?{nome:perfil.nome,area:perfil.area,bio:perfil.bio,tem_foto:Boolean(perfil.tem_foto)}:null,
    aniversario:aniversario?{dia:aniversario.dia,mes:aniversario.mes,compartilhar:Boolean(aniversario.compartilhar)}:null,
    integracoes:{google_agenda:Boolean(google),calendario_apple:Boolean(apple)},
    registros:{mensagens_de_autoria:await contar("SELECT COUNT(*) AS n FROM core_mensagem WHERE usuario_id=?"),chamados_solicitados:await contar("SELECT COUNT(*) AS n FROM core_ti_chamado WHERE solicitante_id=?"),inscricoes_push:await contar("SELECT COUNT(*) AS n FROM core_pushinscricao WHERE usuario_id=?")}
  };
}
