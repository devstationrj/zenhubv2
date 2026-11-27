export function ddlCorporativo(dialeto) {
  const pk=dialeto==="sqlite"?"INTEGER PRIMARY KEY AUTOINCREMENT":"SERIAL PRIMARY KEY";
  return [
    "CREATE TABLE core_corp_perfil (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, setor varchar(30), papel varchar(30) NOT NULL CHECK(papel IN ('colaborador','gestor','diretoria','desenvolvimento','administracao')))",
    `CREATE TABLE core_corp_demanda (
      id ${pk}, origem varchar(30) NOT NULL, destino varchar(30) NOT NULL,
      autor_id integer REFERENCES auth_user(id) ON DELETE SET NULL,
      responsavel_id integer REFERENCES auth_user(id) ON DELETE SET NULL,
      titulo varchar(140) NOT NULL, descricao text NOT NULL,
      categoria varchar(60) NOT NULL, prioridade varchar(15) NOT NULL DEFAULT 'normal',
      estado varchar(25) NOT NULL DEFAULT 'recebida' CHECK(estado IN ('recebida','execucao','dependencia','validacao','concluida','cancelada')),
      prazo varchar(10), criado_em text NOT NULL, atualizado_em text NOT NULL,
      concluido_em text, devolucoes integer NOT NULL DEFAULT 0, versao integer NOT NULL DEFAULT 1,
      demo_chave varchar(60) UNIQUE)`,
    `CREATE TABLE core_corp_evento (
      id ${pk}, demanda_id integer NOT NULL REFERENCES core_corp_demanda(id) ON DELETE CASCADE,
      autor_id integer REFERENCES auth_user(id) ON DELETE SET NULL,
      tipo varchar(30) NOT NULL, mensagem text NOT NULL, criado_em text NOT NULL)`,
    "CREATE INDEX idx_corp_destino ON core_corp_demanda(destino,estado)",
    "CREATE INDEX idx_corp_origem ON core_corp_demanda(origem)",
    "CREATE INDEX idx_corp_eventos ON core_corp_evento(demanda_id,id)"
  ];
}
