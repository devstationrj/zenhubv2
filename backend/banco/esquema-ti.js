// Módulo nativo da Central: contas e sessões continuam nas tabelas existentes.
export function ddlChamados(dialeto) {
  const pk=dialeto==="sqlite"?"INTEGER PRIMARY KEY AUTOINCREMENT":"SERIAL PRIMARY KEY";
  return [
    `CREATE TABLE IF NOT EXISTS core_ti_acesso (
      usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
      setor varchar(30) NOT NULL CHECK(setor IN ('suporte','desenvolvimento','infraestrutura','seguranca','gestao_ti')),
      PRIMARY KEY(usuario_id,setor))`,
    `CREATE TABLE IF NOT EXISTS core_ti_chamado (
      id ${pk},
      tipo varchar(20) NOT NULL CHECK(tipo IN ('solicitacao','incidente','problema')),
      setor varchar(30) NOT NULL CHECK(setor IN ('suporte','desenvolvimento','infraestrutura','seguranca')),
      titulo varchar(140) NOT NULL, descricao text NOT NULL,
      solicitante_id integer REFERENCES auth_user(id) ON DELETE SET NULL,
      responsavel_id integer REFERENCES auth_user(id) ON DELETE SET NULL,
      status varchar(30) NOT NULL DEFAULT 'triagem',
      impacto varchar(15) NOT NULL DEFAULT '', urgencia varchar(15) NOT NULL DEFAULT '',
      prioridade varchar(15) NOT NULL DEFAULT 'Pendente',
      problema_id integer REFERENCES core_ti_chamado(id) ON DELETE SET NULL,
      criado_em text NOT NULL, atualizado_em text NOT NULL,
      primeira_resposta_em text, prazo_resposta text NOT NULL, prazo_solucao text,
      resolvido_em text, solucao text NOT NULL DEFAULT '')`,
    `CREATE TABLE IF NOT EXISTS core_ti_evento (
      id ${pk}, chamado_id integer NOT NULL REFERENCES core_ti_chamado(id) ON DELETE CASCADE,
      autor_id integer REFERENCES auth_user(id) ON DELETE SET NULL,
      mensagem text NOT NULL, interno smallint NOT NULL DEFAULT 0, criado_em text NOT NULL)`,
    "CREATE INDEX IF NOT EXISTS idx_ti_fila ON core_ti_chamado(setor,status)",
    "CREATE INDEX IF NOT EXISTS idx_ti_solicitante ON core_ti_chamado(solicitante_id)",
    "CREATE INDEX IF NOT EXISTS idx_ti_problema ON core_ti_chamado(problema_id)",
    "CREATE INDEX IF NOT EXISTS idx_ti_evento ON core_ti_evento(chamado_id)"
  ];
}
