// O esquema das tabelas.
//
// Os nomes de tabela e coluna sao os mesmos do banco que o Django criou
// (core_demanda, auth_user...). Isso e de proposito: quem ja tem um
// db.sqlite3 de antes continua com os dados e com a conta de acesso, sem
// migracao de dados — todos os comandos aqui sao CREATE ... IF NOT EXISTS, e
// uma tabela que ja existe nao e tocada.
//
// Tipos: SQLite e PostgreSQL discordam em alguns nomes, e so nisso.
// Booleano e sempre 0/1 (SMALLINT no PostgreSQL) para o SQL do projeto nao
// precisar saber em qual dos dois esta.

function tipos(dialeto) {
  const sqlite = dialeto === "sqlite";
  return {
    pk: sqlite ? "INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT" : "SERIAL PRIMARY KEY",
    texto: (n) => `varchar(${n})`,
    longo: "text",
    inteiro: "integer",
    pequeno: "smallint",
    booleano: sqlite ? "bool" : "SMALLINT",
    data: "date",
    hora: "time",
    dataHora: sqlite ? "datetime" : "TIMESTAMP",
    decimal: sqlite ? "decimal" : "NUMERIC(10,2)",
  };
}

/** Acesso às seções por equipe, sem alterar o nível da conta (0023). */
export function ddlAbasPorEquipe(dialeto) {
  const t = tipos(dialeto);
  return [`CREATE TABLE core_equipeaba (
    equipe_id integer NOT NULL REFERENCES core_equipe (id) ON DELETE CASCADE,
    aba varchar(24) NOT NULL, liberada smallint NOT NULL,
    atualizado_em ${t.dataHora} NOT NULL, PRIMARY KEY (equipe_id, aba))`];
}

/**
 * Inscricoes de push (0026): o endereco que o navegador de cada aparelho gera para
 * receber avisos com o site fechado (Web Push). Uma conta pode ter varios aparelhos.
 */
export function ddlPushInscricoes(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  return [
    `CREATE TABLE core_pushinscricao (
       id ${t.pk},
       usuario_id ${t.inteiro} ${nn} REFERENCES auth_user (id) ON DELETE CASCADE,
       endpoint ${t.texto(1000)} ${nn} UNIQUE,
       p256dh ${t.texto(200)} ${nn},
       auth ${t.texto(100)} ${nn},
       aparelho ${t.texto(200)} ${nn} DEFAULT '',
       criada_em ${t.dataHora} ${nn})`,
    "CREATE INDEX idx_pushinscricao_usuario ON core_pushinscricao (usuario_id)",
  ];
}

/** Conversas fixadas no topo da lista, por conta (0025), como no WhatsApp. */
export function ddlChatFixadas(dialeto) {
  const t = tipos(dialeto);
  return [`ALTER TABLE core_conversamembro ADD COLUMN fixada_em ${t.dataHora} NULL`];
}

/** Equipe que edita o Mural (0033): os membros publicam, editam, excluem e fixam qualquer aviso. */
export function ddlEquipeEditaMural() {
  return ["ALTER TABLE core_equipe ADD COLUMN edita_mural smallint NOT NULL DEFAULT 0"];
}

/** O pedido de 10/11/2026: a equipe Marketing edita o Mural (se existir; no banco local pode nao haver). */
export async function marketingEditaOMural(tx) {
  await tx.executar("UPDATE core_equipe SET edita_mural = 1 WHERE LOWER(nome) = 'marketing'");
}

/** Equipe que nao tem lider (0032): o organograma nao mostra a vaga "Sem lider". */
export function ddlEquipeSemLider() {
  return ["ALTER TABLE core_equipe ADD COLUMN sem_lider smallint NOT NULL DEFAULT 0"];
}

/** Conversas arquivadas por conta (0031): somem da lista e ficam em Arquivados. */
export function ddlChatArquivadas(dialeto) {
  const t = tipos(dialeto);
  return [`ALTER TABLE core_conversamembro ADD COLUMN arquivada_em ${t.dataHora} NULL`];
}

/** Um compromisso compartilhado entre equipes, sem duplicar o evento (0024). */
export function ddlAgendaConjunta() {
  return [`CREATE TABLE core_agendaequipe (
    item_id integer NOT NULL REFERENCES core_itemagenda (id) ON DELETE CASCADE,
    equipe_id integer NOT NULL REFERENCES core_equipe (id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, equipe_id))`,
  "CREATE INDEX idx_agendaequipe_equipe ON core_agendaequipe (equipe_id, item_id)"];
}

/** Arquivos locais e retomada dos anexos do Trello (0022). */
export function ddlMidiasTrello() {
  return [
    "ALTER TABLE core_cartaolink ADD COLUMN origem_cartao varchar(100) NOT NULL DEFAULT ''",
    "ALTER TABLE core_cartaolink ADD COLUMN origem_anexo varchar(100) NOT NULL DEFAULT ''",
    "ALTER TABLE core_cartaolink ADD COLUMN nome_download varchar(500) NOT NULL DEFAULT ''",
    "ALTER TABLE core_cartaolink ADD COLUMN capa smallint NOT NULL DEFAULT 0",
    "ALTER TABLE core_cartaolink ADD COLUMN arquivo varchar(100) NOT NULL DEFAULT ''",
    "ALTER TABLE core_cartaolink ADD COLUMN tipo varchar(10) NOT NULL DEFAULT ''",
    "ALTER TABLE core_cartaolink ADD COLUMN tamanho integer NOT NULL DEFAULT 0",
    "ALTER TABLE core_cartaolink ADD COLUMN estado varchar(12) NOT NULL DEFAULT 'link'",
    "ALTER TABLE core_cartaolink ADD COLUMN erro varchar(240) NOT NULL DEFAULT ''",
    "ALTER TABLE core_cartaolink ADD COLUMN tentativa varchar(64) NOT NULL DEFAULT ''",
    "ALTER TABLE core_cartaolink ADD COLUMN tentativa_em varchar(30) NOT NULL DEFAULT ''",
  ];
}

/** Etapas com nomes unicos dentro do projeto, sem a unicidade global antiga. */
export function ddlEsteirasPorProjeto(dialeto) {
  if (dialeto !== "sqlite") return [
    "ALTER TABLE core_etapa ADD COLUMN projeto_id integer NULL REFERENCES core_projeto (id) ON DELETE CASCADE",
    "ALTER TABLE core_etapa DROP CONSTRAINT core_etapa_nome_key",
    "ALTER TABLE core_etapa ADD CONSTRAINT etapa_nome_no_projeto UNIQUE (projeto_id, nome)",
    "CREATE INDEX idx_etapa_projeto ON core_etapa (projeto_id, posicao)",
    "CREATE INDEX idx_trabalho_projeto ON core_trabalho (projeto_id, etapa_id, posicao)",
  ];
  // SQLite exige reconstruir a tabela para retirar UNIQUE(nome). A unica
  // referencia real a ela e core_trabalho, reconstruida na mesma transacao.
  const etapa = `CREATE TABLE core_etapa_0020 (
    id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, nome varchar(60) NOT NULL,
    descricao text NOT NULL, cor varchar(20) NOT NULL, posicao integer NOT NULL DEFAULT 0,
    entregue bool NOT NULL DEFAULT 0, equipe_id integer NULL REFERENCES core_equipe(id) ON DELETE SET NULL,
    atualizado_em datetime NOT NULL, projeto_id integer NULL REFERENCES core_projeto(id) ON DELETE CASCADE,
    UNIQUE(projeto_id, nome))`;
  const trabalho = ddlEsteira(dialeto)[1].replace("core_trabalho", "core_trabalho_0020").replace("REFERENCES core_etapa", "REFERENCES core_etapa_0020");
  return [etapa, trabalho,
    "INSERT INTO core_etapa_0020 (id,nome,descricao,cor,posicao,entregue,equipe_id,atualizado_em) SELECT id,nome,descricao,cor,posicao,entregue,equipe_id,atualizado_em FROM core_etapa",
    "INSERT INTO core_trabalho_0020 SELECT * FROM core_trabalho",
    "DROP TABLE core_trabalho", "DROP TABLE core_etapa",
    "ALTER TABLE core_etapa_0020 RENAME TO core_etapa", "ALTER TABLE core_trabalho_0020 RENAME TO core_trabalho",
    ...ddlEsteira(dialeto).slice(2), "CREATE INDEX idx_etapa_projeto ON core_etapa (projeto_id, posicao)",
    "CREATE INDEX idx_trabalho_projeto ON core_trabalho (projeto_id, etapa_id, posicao)"];
}

/** Ordem pessoal e convites de lista (0021), sem ampliar o acesso ao quadro. */
export function ddlOrganizacaoDosQuadros(dialeto) {
  const t = tipos(dialeto);
  return [
    `CREATE TABLE IF NOT EXISTS core_quadroordem (
       id ${t.pk}, usuario_id ${t.inteiro} NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
       quadro_id ${t.inteiro} NOT NULL REFERENCES core_quadro (id) ON DELETE CASCADE,
       posicao ${t.inteiro} NOT NULL,
       CONSTRAINT ordem_unica_por_conta UNIQUE (usuario_id, quadro_id))`,
    `CREATE TABLE IF NOT EXISTS core_listamembro (
       id ${t.pk}, lista_id ${t.inteiro} NOT NULL REFERENCES core_lista (id) ON DELETE CASCADE,
       usuario_id ${t.inteiro} NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
       pode_editar ${t.booleano} NOT NULL DEFAULT 0,
       CONSTRAINT membro_unico_por_lista UNIQUE (lista_id, usuario_id))`,
    `CREATE INDEX IF NOT EXISTS idx_listamembro_usuario ON core_listamembro (usuario_id)`,
  ];
}

/** Preferencia da pagina inicial e contadores agregados por area, sem historico de URLs. */
export function ddlVisaoPessoal(dialeto) {
  const t = tipos(dialeto);
  return [
    `CREATE TABLE core_usosecao (
      usuario_id integer NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
      secao varchar(12) NOT NULL,
      acessos integer NOT NULL DEFAULT 1,
      ultimo_em ${t.dataHora} NOT NULL,
      PRIMARY KEY (usuario_id, secao))`,
    `CREATE TABLE core_preferenciavisao (
      usuario_id integer PRIMARY KEY REFERENCES auth_user (id) ON DELETE CASCADE,
      prioridade varchar(12) NOT NULL DEFAULT 'auto')`,
  ];
}

/** Quadros personalizados, colaboracao nos cartoes e importacao do Trello. */
export function ddlDemandasCompletas(dialeto) {
  const t = tipos(dialeto);
  return [
    "ALTER TABLE core_quadro ADD COLUMN descricao text NOT NULL DEFAULT ''",
    "ALTER TABLE core_quadro ADD COLUMN cor varchar(10) NOT NULL DEFAULT 'azul'",
    "ALTER TABLE core_quadro ADD COLUMN capa varchar(100) NOT NULL DEFAULT ''",
    "ALTER TABLE core_lista ADD COLUMN cor varchar(10) NOT NULL DEFAULT 'cinza'",
    `ALTER TABLE core_lista ADD COLUMN arquivada ${t.booleano} NOT NULL DEFAULT 0`,
    "ALTER TABLE core_cartao ADD COLUMN etiquetas text NOT NULL DEFAULT '[]'",
    `ALTER TABLE core_cartao ADD COLUMN arquivado ${t.booleano} NOT NULL DEFAULT 0`,
    `ALTER TABLE core_cartao ADD COLUMN responsavel_id integer NULL REFERENCES auth_user (id) ON DELETE SET NULL`,
    "ALTER TABLE core_cartao ADD COLUMN origem_url varchar(500) NOT NULL DEFAULT ''",
    "ALTER TABLE core_cartao ADD COLUMN extras_trello text NOT NULL DEFAULT '{}'",
    `CREATE TABLE core_cartaoitem (
      id ${t.pk}, cartao_id integer NOT NULL REFERENCES core_cartao (id) ON DELETE CASCADE,
      grupo varchar(200) NOT NULL DEFAULT 'Checklist', texto text NOT NULL,
      feito ${t.booleano} NOT NULL DEFAULT 0, posicao integer NOT NULL DEFAULT 0)`,
    "CREATE INDEX idx_cartaoitem_cartao ON core_cartaoitem (cartao_id, posicao)",
    `CREATE TABLE core_cartaocomentario (
      id ${t.pk}, cartao_id integer NOT NULL REFERENCES core_cartao (id) ON DELETE CASCADE,
      usuario_id integer NULL REFERENCES auth_user (id) ON DELETE SET NULL,
      autor_externo varchar(200) NOT NULL DEFAULT '', texto text NOT NULL, criado_em ${t.dataHora} NOT NULL)`,
    "CREATE INDEX idx_cartaocomentario_cartao ON core_cartaocomentario (cartao_id, id)",
    `CREATE TABLE core_cartaoatividade (
      id ${t.pk}, cartao_id integer NOT NULL REFERENCES core_cartao (id) ON DELETE CASCADE,
      usuario_id integer NULL REFERENCES auth_user (id) ON DELETE SET NULL,
      texto varchar(500) NOT NULL, criado_em ${t.dataHora} NOT NULL)`,
    "CREATE INDEX idx_cartaoatividade_cartao ON core_cartaoatividade (cartao_id, id)",
    `CREATE TABLE core_cartaolink (
      id ${t.pk}, cartao_id integer NOT NULL REFERENCES core_cartao (id) ON DELETE CASCADE,
      nome varchar(200) NOT NULL, url text NOT NULL)`,
    `CREATE TABLE core_importacaotrello (
      id ${t.pk}, usuario_id integer NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
      quadro_id integer NOT NULL REFERENCES core_quadro (id) ON DELETE CASCADE,
      origem_id varchar(100) NOT NULL, conteudo text NOT NULL, criado_em ${t.dataHora} NOT NULL,
      UNIQUE (usuario_id, origem_id))`,
    `CREATE TABLE core_previatrello (
      id varchar(64) PRIMARY KEY, usuario_id integer NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
      conteudo text NOT NULL, expira_em ${t.dataHora} NOT NULL)`,
    "CREATE INDEX idx_mensagem_referencia ON core_mensagem (tipo, ref_id, conversa_id)",
    `ALTER TABLE core_mensagem ADD COLUMN ref_edicao ${t.booleano} NOT NULL DEFAULT 0`,
  ];
}

/** Todos os comandos que criam o esquema, na ordem em que se referenciam. */
export function ddlBase(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  const naoNegativo = (coluna) => `CHECK (${coluna} >= 0)`;

  return [
    // ---------------------------------------------------------------- acesso
    `CREATE TABLE IF NOT EXISTS auth_group (
       id ${t.pk},
       name ${t.texto(150)} ${nn} UNIQUE)`,

    `CREATE TABLE IF NOT EXISTS auth_user (
       id ${t.pk},
       password ${t.texto(128)} ${nn},
       last_login ${t.dataHora} NULL,
       is_superuser ${t.booleano} ${nn},
       username ${t.texto(150)} ${nn} UNIQUE,
       last_name ${t.texto(150)} ${nn},
       email ${t.texto(254)} ${nn},
       is_staff ${t.booleano} ${nn},
       is_active ${t.booleano} ${nn},
       date_joined ${t.dataHora} ${nn},
       first_name ${t.texto(150)} ${nn})`,

    `CREATE TABLE IF NOT EXISTS auth_user_groups (
       id ${t.pk},
       user_id ${t.inteiro} ${nn} REFERENCES auth_user (id) ON DELETE CASCADE,
       group_id ${t.inteiro} ${nn} REFERENCES auth_group (id) ON DELETE CASCADE)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_grupos_do_usuario ON auth_user_groups (user_id, group_id)`,

    // Sessoes de login. Guarda o hash do identificador, nao o identificador: quem
    // le o banco nao consegue se passar por ninguem.
    `CREATE TABLE IF NOT EXISTS sessoes (
       id_hash ${t.texto(64)} PRIMARY KEY,
       usuario_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE CASCADE,
       csrf ${t.texto(64)} ${nn},
       criada_em ${t.dataHora} ${nn},
       expira_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_sessoes_usuario ON sessoes (usuario_id)`,
    `CREATE INDEX IF NOT EXISTS idx_sessoes_expira ON sessoes (expira_em)`,

    // ------------------------------------------------------------- o trabalho
    `CREATE TABLE IF NOT EXISTS core_responsavel (
       id ${t.pk},
       nome ${t.texto(80)} ${nn} UNIQUE,
       area ${t.texto(60)} ${nn},
       ativo ${t.booleano} ${nn},
       atualizado_em ${t.dataHora} ${nn},
       usuario_id ${t.inteiro} NULL UNIQUE REFERENCES auth_user (id) ON DELETE SET NULL)`,

    `CREATE TABLE IF NOT EXISTS core_projeto (
       id ${t.pk},
       nome ${t.texto(140)} ${nn},
       status ${t.texto(20)} ${nn},
       prazo ${t.data} NULL,
       progresso ${t.pequeno} ${nn} ${naoNegativo("progresso")},
       pasta ${t.texto(200)} ${nn},
       descricao ${t.longo} ${nn},
       criado_em ${t.dataHora} ${nn},
       responsavel_id ${t.inteiro} NULL REFERENCES core_responsavel (id) ON DELETE SET NULL,
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_projeto_responsavel ON core_projeto (responsavel_id)`,

    `CREATE TABLE IF NOT EXISTS core_demanda (
       id ${t.pk},
       titulo ${t.texto(200)} ${nn},
       canal ${t.texto(20)} ${nn},
       etapa ${t.texto(20)} ${nn},
       prioridade ${t.texto(10)} ${nn},
       prazo ${t.data} NULL,
       observacoes ${t.longo} ${nn},
       trello_card_id ${t.texto(40)} ${nn},
       criado_em ${t.dataHora} ${nn},
       atualizado_em ${t.dataHora} ${nn},
       projeto_id ${t.inteiro} NULL REFERENCES core_projeto (id) ON DELETE SET NULL,
       responsavel_id ${t.inteiro} NULL REFERENCES core_responsavel (id) ON DELETE SET NULL,
       imagem ${t.texto(100)} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_demanda_trello ON core_demanda (trello_card_id)`,
    `CREATE INDEX IF NOT EXISTS idx_demanda_projeto ON core_demanda (projeto_id)`,
    `CREATE INDEX IF NOT EXISTS idx_demanda_responsavel ON core_demanda (responsavel_id)`,
    `CREATE INDEX IF NOT EXISTS idx_demanda_etapa ON core_demanda (etapa)`,

    `CREATE TABLE IF NOT EXISTS core_itemagenda (
       id ${t.pk},
       titulo ${t.texto(200)} ${nn},
       data ${t.data} ${nn},
       hora ${t.hora} NULL,
       tipo ${t.texto(20)} ${nn},
       canal ${t.texto(20)} ${nn},
       observacoes ${t.longo} ${nn},
       mlabs_post_id ${t.texto(40)} ${nn},
       responsavel_id ${t.inteiro} NULL REFERENCES core_responsavel (id) ON DELETE SET NULL,
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_agenda_data ON core_itemagenda (data)`,
    `CREATE INDEX IF NOT EXISTS idx_agenda_responsavel ON core_itemagenda (responsavel_id)`,

    `CREATE TABLE IF NOT EXISTS core_metrica (
       id ${t.pk},
       canal ${t.texto(20)} ${nn},
       periodo ${t.data} ${nn},
       investimento ${t.decimal} ${nn},
       alcance ${t.inteiro} ${nn} ${naoNegativo("alcance")},
       leads ${t.inteiro} ${nn} ${naoNegativo("leads")},
       conversas ${t.inteiro} ${nn} ${naoNegativo("conversas")},
       origem ${t.texto(20)} ${nn},
       observacoes ${t.longo} ${nn},
       atualizado_em ${t.dataHora} ${nn},
       CONSTRAINT metrica_unica_por_canal_periodo UNIQUE (canal, periodo))`,

    `CREATE TABLE IF NOT EXISTS core_influenciador (
       id ${t.pk},
       nome ${t.texto(120)} ${nn},
       rede ${t.texto(20)} ${nn},
       handle ${t.texto(80)} ${nn},
       seguidores ${t.inteiro} ${nn} ${naoNegativo("seguidores")},
       status ${t.texto(20)} ${nn},
       contrato_ate ${t.data} NULL,
       entregas_mes ${t.pequeno} ${nn} ${naoNegativo("entregas_mes")},
       proxima_entrega ${t.data} NULL,
       observacoes ${t.longo} ${nn},
       atualizado_em ${t.dataHora} ${nn})`,

    `CREATE TABLE IF NOT EXISTS core_novelinha (
       id ${t.pk},
       titulo ${t.texto(160)} ${nn},
       episodio ${t.pequeno} NULL ${naoNegativo("episodio")},
       status ${t.texto(20)} ${nn},
       canal ${t.texto(20)} ${nn},
       publicacao ${t.data} NULL,
       sinopse ${t.longo} ${nn},
       responsavel_id ${t.inteiro} NULL REFERENCES core_responsavel (id) ON DELETE SET NULL,
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_novelinha_responsavel ON core_novelinha (responsavel_id)`,

    `CREATE TABLE IF NOT EXISTS core_perfildiretor (
       id ${t.pk},
       nome ${t.texto(120)} ${nn},
       cargo ${t.texto(80)} ${nn},
       rede ${t.texto(20)} ${nn},
       handle ${t.texto(80)} ${nn},
       meta_semanal ${t.pequeno} ${nn} ${naoNegativo("meta_semanal")},
       posts_semana ${t.pequeno} ${nn} ${naoNegativo("posts_semana")},
       ultimo_post ${t.data} NULL,
       observacoes ${t.longo} ${nn},
       atualizado_em ${t.dataHora} ${nn})`,

    `CREATE TABLE IF NOT EXISTS core_arquivo (
       id ${t.pk},
       nome ${t.texto(160)} ${nn},
       tipo ${t.texto(20)} ${nn},
       url ${t.texto(200)} ${nn},
       observacoes ${t.longo} ${nn},
       projeto_id ${t.inteiro} NULL REFERENCES core_projeto (id) ON DELETE SET NULL,
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_arquivo_projeto ON core_arquivo (projeto_id)`,

    `CREATE TABLE IF NOT EXISTS core_movimento (
       id ${t.pk},
       tipo ${t.texto(20)} ${nn},
       texto ${t.longo} ${nn},
       criado_em ${t.dataHora} ${nn},
       demanda_id ${t.inteiro} ${nn} REFERENCES core_demanda (id) ON DELETE CASCADE,
       usuario_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_movimento_demanda ON core_movimento (demanda_id, criado_em)`,
    `CREATE INDEX IF NOT EXISTS idx_movimento_usuario ON core_movimento (usuario_id)`,
  ];
}

/**
 * As imagens anexadas a uma demanda (migracao 0002). Uma demanda pode ter
 * varias; a capa e a que `core_demanda.imagem` aponta — como no Trello.
 */
export function ddlAnexos(dialeto) {
  const t = tipos(dialeto);
  return [
    `CREATE TABLE IF NOT EXISTS core_anexo (
       id ${t.pk},
       demanda_id ${t.inteiro} NOT NULL REFERENCES core_demanda (id) ON DELETE CASCADE,
       arquivo ${t.texto(100)} NOT NULL,
       nome ${t.texto(160)} NOT NULL,
       criado_em ${t.dataHora} NOT NULL,
       usuario_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_anexo_demanda ON core_anexo (demanda_id, id)`,
    `CREATE INDEX IF NOT EXISTS idx_anexo_usuario ON core_anexo (usuario_id)`,
  ];
}

/**
 * As imagens de um item da agenda (migracao 0003): o mesmo jeito da demanda —
 * varias por item, e a capa e a que `core_itemagenda.imagem` aponta.
 */
export function ddlAnexosDaAgenda(dialeto) {
  const t = tipos(dialeto);
  return [
    `ALTER TABLE core_itemagenda ADD COLUMN imagem ${t.texto(100)} NOT NULL DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS core_anexoagenda (
       id ${t.pk},
       item_id ${t.inteiro} NOT NULL REFERENCES core_itemagenda (id) ON DELETE CASCADE,
       arquivo ${t.texto(100)} NOT NULL,
       nome ${t.texto(160)} NOT NULL,
       criado_em ${t.dataHora} NOT NULL,
       usuario_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_anexoagenda_item ON core_anexoagenda (item_id, id)`,
    `CREATE INDEX IF NOT EXISTS idx_anexoagenda_usuario ON core_anexoagenda (usuario_id)`,
  ];
}

/**
 * A foto da pessoa da equipe e a marca de lider (migracao 0005). A foto e uma
 * so e mora na propria linha; o lider e quem aparece no topo da tela Equipe.
 */
export function ddlFotoDaEquipe(dialeto) {
  const t = tipos(dialeto);
  return [
    `ALTER TABLE core_responsavel ADD COLUMN foto ${t.texto(100)} NOT NULL DEFAULT ''`,
    `ALTER TABLE core_responsavel ADD COLUMN lider ${t.booleano} NOT NULL DEFAULT 0`,
  ];
}

/** A biografia da pessoa da equipe (migracao 0006): um texto curto, mostrado no cartao. */
export function ddlBiografiaDaEquipe(dialeto) {
  const t = tipos(dialeto);
  return [`ALTER TABLE core_responsavel ADD COLUMN bio ${t.longo} NOT NULL DEFAULT ''`];
}

/**
 * Os quadros das Demandas (migracao 0007), no jeito do Trello: cada conta tem os
 * seus quadros, com listas e cartoes, e pode compartilhar um quadro com outras
 * contas (quem edita e quem so ve). O cartao e uma demanda (prazo, prioridade,
 * concluida) ou uma anotacao (texto livre com cor de post-it).
 *
 * Substitui core_demanda, core_movimento e core_anexo, que saem nesta migracao
 * (decisao de 05/10/2026: comecar do zero).
 */
export function ddlQuadros(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  return [
    "DROP TABLE IF EXISTS core_movimento",
    "DROP TABLE IF EXISTS core_anexo",
    "DROP TABLE IF EXISTS core_demanda",

    `CREATE TABLE IF NOT EXISTS core_quadro (
       id ${t.pk},
       nome ${t.texto(80)} ${nn},
       dono_id ${t.inteiro} ${nn} REFERENCES auth_user (id) ON DELETE CASCADE,
       criado_em ${t.dataHora} ${nn},
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_quadro_dono ON core_quadro (dono_id)`,

    `CREATE TABLE IF NOT EXISTS core_quadromembro (
       id ${t.pk},
       quadro_id ${t.inteiro} ${nn} REFERENCES core_quadro (id) ON DELETE CASCADE,
       usuario_id ${t.inteiro} ${nn} REFERENCES auth_user (id) ON DELETE CASCADE,
       pode_editar ${t.booleano} ${nn},
       CONSTRAINT membro_unico_por_quadro UNIQUE (quadro_id, usuario_id))`,
    `CREATE INDEX IF NOT EXISTS idx_quadromembro_usuario ON core_quadromembro (usuario_id)`,

    `CREATE TABLE IF NOT EXISTS core_lista (
       id ${t.pk},
       quadro_id ${t.inteiro} ${nn} REFERENCES core_quadro (id) ON DELETE CASCADE,
       nome ${t.texto(60)} ${nn},
       posicao ${t.inteiro} ${nn},
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_lista_quadro ON core_lista (quadro_id, posicao)`,

    `CREATE TABLE IF NOT EXISTS core_cartao (
       id ${t.pk},
       lista_id ${t.inteiro} ${nn} REFERENCES core_lista (id) ON DELETE CASCADE,
       tipo ${t.texto(10)} ${nn},
       titulo ${t.texto(200)} ${nn},
       texto ${t.longo} ${nn},
       prazo ${t.data} NULL,
       prioridade ${t.texto(10)} ${nn},
       concluida ${t.booleano} ${nn},
       cor ${t.texto(10)} ${nn},
       posicao ${t.inteiro} ${nn},
       imagem ${t.texto(100)} ${nn},
       criado_por_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL,
       criado_em ${t.dataHora} ${nn},
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_cartao_lista ON core_cartao (lista_id, posicao)`,
    `CREATE INDEX IF NOT EXISTS idx_cartao_prazo ON core_cartao (prazo)`,

    `CREATE TABLE IF NOT EXISTS core_anexocartao (
       id ${t.pk},
       cartao_id ${t.inteiro} ${nn} REFERENCES core_cartao (id) ON DELETE CASCADE,
       arquivo ${t.texto(100)} ${nn},
       nome ${t.texto(160)} ${nn},
       criado_em ${t.dataHora} ${nn},
       usuario_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_anexocartao_cartao ON core_anexocartao (cartao_id, id)`,
  ];
}

/**
 * Pedidos de acesso (migracao 0008): quem ainda nao tem conta pede pelo e-mail na
 * tela de entrar; quem administra aceita (vira pessoa + conta) ou recusa. A senha
 * ja chega em hash, no mesmo formato de auth_user, e vai inteira para a conta aceita.
 */
export function ddlPedidosDeAcesso(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  return [
    `CREATE TABLE IF NOT EXISTS core_pedidoacesso (
       id ${t.pk},
       nome ${t.texto(80)} ${nn},
       email ${t.texto(254)} ${nn} UNIQUE,
       password ${t.texto(128)} ${nn},
       criado_em ${t.dataHora} ${nn},
       ip ${t.texto(64)} ${nn})`,
  ];
}

/**
 * A agenda compartilhada (migracao 0011): cada item diz quem o ve — todo mundo
 * (o padrao, como sempre foi), so uma equipe (equipe_id) ou so quem criou
 * ("pessoal": o responsavel). A regra de quem ve mora em dominio/consultas.js.
 */
export function ddlAgendaCompartilhada(dialeto) {
  const t = tipos(dialeto);
  return [
    `ALTER TABLE core_itemagenda ADD COLUMN visibilidade ${t.texto(20)} NOT NULL DEFAULT 'todos'`,
    `ALTER TABLE core_itemagenda ADD COLUMN equipe_id ${t.inteiro} NULL REFERENCES core_equipe (id) ON DELETE SET NULL`,
    `CREATE INDEX IF NOT EXISTS idx_agenda_equipe ON core_itemagenda (equipe_id)`,
  ];
}

/**
 * A esteira de producao (migracao 0012): as etapas do trabalho (Pedido -> ... ->
 * Publicado), cada uma com a equipe que recebe o trabalho naquele passo, e os
 * trabalhos, que andam de etapa em etapa. Esteira (kanban), Pauta (lista) e Zen
 * Fluxo (as etapas em sequencia) sao tres visoes destas duas tabelas.
 */
export function ddlEsteira(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  return [
    `CREATE TABLE IF NOT EXISTS core_etapa (
       id ${t.pk},
       nome ${t.texto(60)} ${nn} UNIQUE,
       descricao ${t.longo} ${nn},
       cor ${t.texto(20)} ${nn},
       posicao ${t.inteiro} ${nn} DEFAULT 0,
       entregue ${t.booleano} ${nn} DEFAULT 0,
       equipe_id ${t.inteiro} NULL REFERENCES core_equipe (id) ON DELETE SET NULL,
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE TABLE IF NOT EXISTS core_trabalho (
       id ${t.pk},
       titulo ${t.texto(200)} ${nn},
       tipo ${t.texto(20)} ${nn},
       descricao ${t.longo} ${nn},
       etapa_id ${t.inteiro} ${nn} REFERENCES core_etapa (id),
       posicao ${t.inteiro} ${nn} DEFAULT 0,
       prioridade ${t.texto(10)} ${nn},
       urgente ${t.booleano} ${nn} DEFAULT 0,
       prazo ${t.data} NULL,
       aprovacao ${t.texto(20)} ${nn} DEFAULT '',
       equipe_id ${t.inteiro} NULL REFERENCES core_equipe (id) ON DELETE SET NULL,
       responsavel_id ${t.inteiro} NULL REFERENCES core_responsavel (id) ON DELETE SET NULL,
       projeto_id ${t.inteiro} NULL REFERENCES core_projeto (id) ON DELETE SET NULL,
       criado_por_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL,
       criado_em ${t.dataHora} ${nn},
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_trabalho_etapa ON core_trabalho (etapa_id, posicao)`,
    `CREATE INDEX IF NOT EXISTS idx_trabalho_prazo ON core_trabalho (prazo)`,
    `CREATE INDEX IF NOT EXISTS idx_trabalho_equipe ON core_trabalho (equipe_id)`,
    `CREATE INDEX IF NOT EXISTS idx_trabalho_responsavel ON core_trabalho (responsavel_id)`,
  ];
}

/**
 * Mural e Chat (migracao 0013). O aviso do mural e para toda a empresa (equipe_id
 * nulo) ou para uma equipe. A conversa do chat e geral (uma so), de uma equipe
 * (uma por equipe) ou direta (entre duas contas, membros em core_conversamembro);
 * as mensagens ficam em core_mensagem.
 */
export function ddlMuralEChat(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  return [
    `CREATE TABLE IF NOT EXISTS core_aviso (
       id ${t.pk},
       titulo ${t.texto(160)} ${nn},
       texto ${t.longo} ${nn},
       fixado ${t.booleano} ${nn} DEFAULT 0,
       equipe_id ${t.inteiro} NULL REFERENCES core_equipe (id) ON DELETE CASCADE,
       criado_por_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL,
       criado_em ${t.dataHora} ${nn},
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_aviso_equipe ON core_aviso (equipe_id, fixado, criado_em)`,
    `CREATE TABLE IF NOT EXISTS core_conversa (
       id ${t.pk},
       tipo ${t.texto(10)} ${nn},
       nome ${t.texto(80)} ${nn} DEFAULT '',
       equipe_id ${t.inteiro} NULL REFERENCES core_equipe (id) ON DELETE CASCADE,
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_conversa_equipe ON core_conversa (equipe_id)`,
    `CREATE TABLE IF NOT EXISTS core_conversamembro (
       id ${t.pk},
       conversa_id ${t.inteiro} ${nn} REFERENCES core_conversa (id) ON DELETE CASCADE,
       usuario_id ${t.inteiro} ${nn} REFERENCES auth_user (id) ON DELETE CASCADE,
       lido_em ${t.dataHora} NULL)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_conversamembro_unico ON core_conversamembro (conversa_id, usuario_id)`,
    `CREATE INDEX IF NOT EXISTS idx_conversamembro_usuario ON core_conversamembro (usuario_id)`,
    `CREATE TABLE IF NOT EXISTS core_mensagem (
       id ${t.pk},
       conversa_id ${t.inteiro} ${nn} REFERENCES core_conversa (id) ON DELETE CASCADE,
       usuario_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL,
       texto ${t.longo} ${nn},
       criado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_mensagem_conversa ON core_mensagem (conversa_id, id)`,
  ];
}

/**
 * Chat rico e notificacoes (migracao 0014). A mensagem ganha tipo (texto, figurinha,
 * imagem, video, arquivo, cartao, trabalho), o anexo (arquivo em media/chat/) e a
 * referencia (o cartao ou o trabalho compartilhado); as reacoes com emoji ficam em
 * core_reacao. core_notificacao e o sino de cada conta: um texto, um link e se ja leu.
 */
export function ddlChatRicoENotificacoes(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  return [
    `ALTER TABLE core_mensagem ADD COLUMN tipo ${t.texto(20)} ${nn} DEFAULT 'texto'`,
    `ALTER TABLE core_mensagem ADD COLUMN arquivo ${t.texto(200)} ${nn} DEFAULT ''`,
    `ALTER TABLE core_mensagem ADD COLUMN nome_arquivo ${t.texto(160)} ${nn} DEFAULT ''`,
    `ALTER TABLE core_mensagem ADD COLUMN tamanho ${t.inteiro} ${nn} DEFAULT 0`,
    `ALTER TABLE core_mensagem ADD COLUMN ref_id ${t.inteiro} NULL`,
    `CREATE TABLE IF NOT EXISTS core_reacao (
       id ${t.pk},
       mensagem_id ${t.inteiro} ${nn} REFERENCES core_mensagem (id) ON DELETE CASCADE,
       usuario_id ${t.inteiro} ${nn} REFERENCES auth_user (id) ON DELETE CASCADE,
       emoji ${t.texto(16)} ${nn})`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_reacao_unica ON core_reacao (mensagem_id, usuario_id, emoji)`,
    `CREATE TABLE IF NOT EXISTS core_notificacao (
       id ${t.pk},
       usuario_id ${t.inteiro} ${nn} REFERENCES auth_user (id) ON DELETE CASCADE,
       tipo ${t.texto(30)} ${nn},
       texto ${t.texto(240)} ${nn},
       link ${t.texto(240)} ${nn} DEFAULT '',
       lida ${t.booleano} ${nn} DEFAULT 0,
       criado_em ${t.dataHora} ${nn})`,
    `CREATE INDEX IF NOT EXISTS idx_notificacao_conta ON core_notificacao (usuario_id, lida, id)`,
  ];
}

/**
 * Apagar conversa so para mim (migracao 0015), como no WhatsApp: a linha de membro
 * guarda ate quando a pessoa apagou; o que veio antes some so para ela.
 */
export function ddlConversasApagaveis(dialeto) {
  const t = tipos(dialeto);
  return [`ALTER TABLE core_conversamembro ADD COLUMN apagado_em ${t.dataHora} NULL`];
}

/**
 * Grupos do chat (migracao 0016): a conversa do tipo "grupo" tem quem criou, quando
 * nasce, quando encerrou (null = ativa) e, se for temporaria, a data em que encerra
 * sozinha. Os membros sao PESSOAS da equipe (core_conversapessoa: entrou/saiu), e um
 * grupo "entre equipes" liga equipes inteiras (core_conversaequipe): quem entra ou sai
 * de uma dessas equipes entra ou sai do grupo sozinho.
 */
export function ddlGruposDoChat(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  return [
    `ALTER TABLE core_conversa ADD COLUMN criado_por_id ${t.inteiro} NULL REFERENCES auth_user (id) ON DELETE SET NULL`,
    `ALTER TABLE core_conversa ADD COLUMN criada_em ${t.dataHora} NULL`,
    `ALTER TABLE core_conversa ADD COLUMN encerrada_em ${t.dataHora} NULL`,
    `ALTER TABLE core_conversa ADD COLUMN encerra_em ${t.data} NULL`,
    `CREATE TABLE IF NOT EXISTS core_conversapessoa (
       id ${t.pk},
       conversa_id ${t.inteiro} ${nn} REFERENCES core_conversa (id) ON DELETE CASCADE,
       pessoa_id ${t.inteiro} ${nn} REFERENCES core_responsavel (id) ON DELETE CASCADE,
       entrou_em ${t.dataHora} ${nn},
       saiu_em ${t.dataHora} NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_conversapessoa_conversa ON core_conversapessoa (conversa_id, pessoa_id)`,
    `CREATE INDEX IF NOT EXISTS idx_conversapessoa_pessoa ON core_conversapessoa (pessoa_id)`,
    `CREATE TABLE IF NOT EXISTS core_conversaequipe (
       id ${t.pk},
       conversa_id ${t.inteiro} ${nn} REFERENCES core_conversa (id) ON DELETE CASCADE,
       equipe_id ${t.inteiro} ${nn} REFERENCES core_equipe (id) ON DELETE CASCADE)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_conversaequipe_unico ON core_conversaequipe (conversa_id, equipe_id)`,
  ];
}

/**
 * Capas e visual dos projetos e arquivos (migracao 0010): o cartao do projeto tem
 * uma imagem de capa e e personalizado (cor, borda, fonte do titulo); o arquivo
 * tambem ganha capa. Imagem fica em media/projetos/ e media/arquivos/.
 */
export function ddlCapasDeProjeto(dialeto) {
  const t = tipos(dialeto);
  return [
    `ALTER TABLE core_projeto ADD COLUMN capa ${t.texto(100)} NOT NULL DEFAULT ''`,
    `ALTER TABLE core_projeto ADD COLUMN cor ${t.texto(20)} NOT NULL DEFAULT 'azul'`,
    `ALTER TABLE core_projeto ADD COLUMN borda ${t.texto(20)} NOT NULL DEFAULT 'fina'`,
    `ALTER TABLE core_projeto ADD COLUMN fonte ${t.texto(20)} NOT NULL DEFAULT 'padrao'`,
    `ALTER TABLE core_arquivo ADD COLUMN capa ${t.texto(100)} NOT NULL DEFAULT ''`,
  ];
}

/**
 * Equipes e configuracao do painel (migracao 0009).
 *
 * Equipe e um setor ou um grupo de trabalho (Audiovisual, Design, Diretoria...), com
 * um lider e membros — pessoas da equipe (core_responsavel), nao contas: quem ainda
 * nao entra no painel tambem pode estar numa equipe. Uma pessoa pode estar em varias.
 * core_configuracao guarda escolhas do painel inteiro (chave -> valor), como quais
 * abas em desenvolvimento ja aparecem para todo mundo.
 */
export function ddlEquipes(dialeto) {
  const t = tipos(dialeto);
  const nn = "NOT NULL";
  return [
    `CREATE TABLE IF NOT EXISTS core_equipe (
       id ${t.pk},
       nome ${t.texto(80)} ${nn} UNIQUE,
       cor ${t.texto(20)} ${nn},
       descricao ${t.longo} ${nn},
       lider_id ${t.inteiro} NULL REFERENCES core_responsavel (id) ON DELETE SET NULL,
       atualizado_em ${t.dataHora} ${nn})`,
    `CREATE TABLE IF NOT EXISTS core_equipemembro (
       id ${t.pk},
       equipe_id ${t.inteiro} ${nn} REFERENCES core_equipe (id) ON DELETE CASCADE,
       pessoa_id ${t.inteiro} ${nn} REFERENCES core_responsavel (id) ON DELETE CASCADE)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_equipemembro_unico ON core_equipemembro (equipe_id, pessoa_id)`,
    `CREATE INDEX IF NOT EXISTS idx_equipemembro_pessoa ON core_equipemembro (pessoa_id)`,
    `CREATE TABLE IF NOT EXISTS core_configuracao (
       chave ${t.texto(60)} PRIMARY KEY,
       valor ${t.texto(200)} ${nn},
       atualizado_em ${t.dataHora} ${nn})`,
  ];
}

/**
 * Capa do influenciador (migracao 0017): uma foto ou print do perfil, guardada na
 * propria linha, em media/influenciadores/ — como a capa do projeto e do arquivo.
 */
export function ddlCapaDeInfluenciador(dialeto) {
  const t = tipos(dialeto);
  return [`ALTER TABLE core_influenciador ADD COLUMN capa ${t.texto(100)} NOT NULL DEFAULT ''`];
}

/** O enquadramento das imagens personalizadas (03/11/2026): foco e zoom por arquivo de media/. */
export function ddlAjusteDeImagem(dialeto) {
  const t = tipos(dialeto);
  return [`CREATE TABLE IF NOT EXISTS core_ajusteimagem (
       arquivo ${t.texto(200)} PRIMARY KEY,
       foco_x smallint NOT NULL DEFAULT 50,
       foco_y smallint NOT NULL DEFAULT 50,
       zoom smallint NOT NULL DEFAULT 100,
       atualizado_em ${t.dataHora} NOT NULL)`];
}

/** O Mural em carrossel (03/11/2026): o aviso ganha uma imagem de capa. */
/** 0029: a equipe dona do projeto e do arquivo, as fontes de Metricas que cada equipe ve e a hierarquia das equipes. */
export function ddlAlcancePorEquipe(dialeto) {
  const t = tipos(dialeto);
  return [
    "ALTER TABLE core_projeto ADD COLUMN equipe_id integer NULL",
    "ALTER TABLE core_arquivo ADD COLUMN equipe_id integer NULL",
    // A hierarquia do organograma: a equipe de cima (nula = logo abaixo da raiz) e a ordem entre irmas.
    "ALTER TABLE core_equipe ADD COLUMN pai_id integer NULL",
    "ALTER TABLE core_equipe ADD COLUMN posicao integer NOT NULL DEFAULT 0",
    `CREATE TABLE IF NOT EXISTS core_equipefonte (
       equipe_id integer NOT NULL,
       fonte ${t.texto(40)} NOT NULL,
       liberada smallint NOT NULL DEFAULT 1,
       atualizado_em ${t.dataHora} NOT NULL,
       PRIMARY KEY (equipe_id, fonte))`,
    // A paleta de cores personalizada (dominio/paleta.js).
    `CREATE TABLE IF NOT EXISTS core_cor (
       id ${t.pk},
       nome ${t.texto(40)} NOT NULL UNIQUE,
       hex ${t.texto(7)} NOT NULL,
       posicao integer NOT NULL DEFAULT 0,
       atualizado_em ${t.dataHora} NOT NULL)`,
    "CREATE INDEX IF NOT EXISTS core_projeto_equipe_idx ON core_projeto (equipe_id)",
    "CREATE INDEX IF NOT EXISTS core_arquivo_equipe_idx ON core_arquivo (equipe_id)",
  ];
}

/**
 * 0030: o arquivo anexado de verdade (PDF, planilha, apresentacao...) na aba Arquivos, e a
 * atribuicao pedida em 05/11/2026: tudo o que estava sem equipe vai para o Marketing (os
 * arquivos e o projeto Zen Cast); os outros projetos ficam sem equipe, so para quem administra,
 * ate cada setor assumir o seu.
 */
export function ddlArquivosAnexados(dialeto) {
  const t = tipos(dialeto);
  return [
    `ALTER TABLE core_arquivo ADD COLUMN arquivo ${t.texto(200)} NOT NULL DEFAULT ''`,
    `ALTER TABLE core_arquivo ADD COLUMN arquivo_nome ${t.texto(255)} NOT NULL DEFAULT ''`,
    "ALTER TABLE core_arquivo ADD COLUMN arquivo_tamanho integer NOT NULL DEFAULT 0",
  ];
}
export async function atribuirAoMarketing(tx) {
  const marketing = await tx.um("SELECT id FROM core_equipe WHERE LOWER(nome) = 'marketing' ORDER BY id LIMIT 1");
  if (!marketing) return;
  await tx.executar("UPDATE core_arquivo SET equipe_id = ? WHERE equipe_id IS NULL", [marketing.id]);
  await tx.executar("UPDATE core_projeto SET equipe_id = ? WHERE equipe_id IS NULL AND LOWER(REPLACE(nome, ' ', '')) LIKE 'zencast%'", [marketing.id]);
}

export function ddlMuralCarrossel(dialeto) {
  const t = tipos(dialeto);
  return [`ALTER TABLE core_aviso ADD COLUMN capa ${t.texto(100)} NOT NULL DEFAULT ''`];
}

/** 0034: áreas de trabalho das equipes e bases CSV preservadas como texto. */
export function ddlAreasTrabalho(dialeto) {
  const t = tipos(dialeto);
  return [
    `CREATE TABLE core_areatrabalho (
      id ${t.pk}, nome ${t.texto(100)} NOT NULL, descricao text NOT NULL DEFAULT '',
      equipe_id integer NULL REFERENCES core_equipe (id) ON DELETE SET NULL,
      cor ${t.texto(20)} NOT NULL DEFAULT 'azul', atualizado_em ${t.dataHora} NOT NULL)`,
    `CREATE TABLE core_basearea (
      id ${t.pk}, area_id integer NOT NULL REFERENCES core_areatrabalho (id) ON DELETE CASCADE,
      nome ${t.texto(100)} NOT NULL, colunas text NOT NULL, linhas text NOT NULL,
      quantidade integer NOT NULL, hash ${t.texto(64)} NOT NULL, criado_em ${t.dataHora} NOT NULL,
      UNIQUE (area_id, hash))`,
    "CREATE INDEX core_areatrabalho_equipe_idx ON core_areatrabalho (equipe_id)",
  ];
}

/**
 * Pesquisa anônima (10/11/2026). De propósito, NENHUMA coluna diz quem respondeu
 * nem quando (conta, pessoa, IP, navegador, data): só o mês. Acrescentar uma
 * delas quebra o anonimato — e o test/pesquisa.test.js.
 */
export function ddlPesquisaAnonima(dialeto) {
  const t = tipos(dialeto);
  return [
    `CREATE TABLE core_respostapesquisa (
      id ${t.pk}, ciclo ${t.texto(7)} NOT NULL,
      satisfacao integer NOT NULL, enps integer NOT NULL, clima integer NOT NULL,
      lideranca integer NOT NULL, reconhecimento integer NOT NULL,
      plano ${t.texto(30)} NOT NULL, comentario text NULL)`,
    "CREATE INDEX core_respostapesquisa_ciclo_idx ON core_respostapesquisa (ciclo)",
  ];
}
