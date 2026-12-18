import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";

import { newDb } from "pg-mem";

import { arquivoSqliteDe, abrirBanco } from "../backend/banco/index.js";
import { GRUPOS, MIGRACOES, migrar } from "../backend/banco/migracoes.js";
import { BancoPostgres, numerarMarcas } from "../backend/banco/postgres.js";
import { BancoSqlite } from "../backend/banco/sqlite.js";

const TABELAS = [
  "auth_group", "auth_user", "auth_user_groups", "sessoes", "core_responsavel", "core_projeto",
  "core_itemagenda", "core_metrica", "core_influenciador", "core_perfildiretor", "core_arquivo",
  "core_agendaequipe", "core_equipeaba", "core_quadro", "core_quadromembro", "core_quadroordem", "core_listamembro", "core_lista", "core_cartao", "core_anexocartao",
  "core_areatrabalho", "core_basearea", "core_mfa_pending", "core_mfa_recovery", "core_dispositivo_confiavel",
  "core_meet_externo", "core_meet_apresentacao_historico", "core_meet_ampliavel", "core_meet_quadro_salvo",
  "core_meet_deck_salvo", "core_meet_quadro_acesso", "core_meet_deck_acesso", "core_meet_original_salvo",
  "core_meet_original_versao", "core_meet_original_acesso", "core_meet_seguranca_evento",
];

async function nomesDasTabelasSqlite(banco) {
  return (await banco.consultar("SELECT name FROM sqlite_master WHERE type = 'table'")).map((l) => l.name);
}

describe("SQLite: banco novo", () => {
  test("a migracao cria o esquema e os tres grupos, e rodar de novo nao faz nada", async () => {
    const banco = new BancoSqlite(":memory:");
    assert.deepEqual(await migrar(banco), ["0001_base", "0002_anexos", "0003_imagens_da_agenda", "0004_sem_21live_e_novelinhas", "0005_foto_e_lider_da_equipe", "0006_biografia_da_equipe", "0007_quadros_pessoais", "0008_pedidos_de_acesso", "0009_equipes_e_configuracao", "0010_capas_de_projeto", "0011_agenda_compartilhada", "0012_esteira", "0013_mural_e_chat", "0014_chat_rico_e_notificacoes", "0015_conversas_apagaveis", "0016_grupos_do_chat", "0017_capa_de_influenciador", "0018_demandas_completas", "0019_visao_pessoal", "0020_esteiras_por_projeto", "0021_organizacao_dos_quadros", "0022_midias_trello", "0023_abas_por_equipe", "0024_agenda_conjunta", "0025_chat_fixadas", "0026_push_e_demandas_no_sino", "0027_mural_carrossel", "0028_ajuste_de_imagem", "0029_alcance_por_equipe", "0030_arquivos_anexados", "0031_chat_arquivadas", "0032_equipe_sem_lider", "0033_equipe_edita_mural", "0034_areas_de_trabalho", "0035_tipo_da_demanda", "0036_pesquisa_anonima", "0037_pesquisa_observacoes_plano", "0038_percepcoes_da_pesquisa", "0039_obstaculos_na_pesquisa", "0040_senha_inicial_provisoria", "0041_grupos_com_participacao_explicita", "0042_chamados_ti", "0043_expansao_corporativa", "0044_organograma_delegado", "0045_reunioes_agendadas", "0046_chat_setores_fixos", "0047_agenda_reunioes_equipes", "0048_gestao_sessoes", "0049_mfa_totp", "0050_dispositivos_reconhecidos", "0052_meet_links_externos", "0053_meet_historico_apresentacoes", "0054_meet_convites_ampliaveis", "0055_meet_biblioteca_quadros", "0056_meet_biblioteca_apresentacoes", "0057_meet_biblioteca_individual", "0058_meet_originais", "0059_meet_seguranca_eventos", "0060_meet_originais_cifra", "0061_agenda_grupos", "0062_google_agenda_oauth", "0063_apple_agenda_assinatura", "0064_agenda_confirmacoes", "0065_agenda_lembretes", "0066_agenda_aniversarios", "0067_corp_processos", "0068_corp_conhecimento", "0069_ti_atendimento", "0070_ti_qualidade", "0071_insights_tv", "0072_automacoes_base", "0073_demandas_recorrentes", "0074_lembretes_corporativos", "0075_reunioes_remover_agenda", "0076_ti_escalonamento", "0077_corp_aprovacao_etapas", "0078_corp_notificacoes", "0079_auditoria_corporativa", "0080_wikizen_estrutura", "0081_dependencias_cartoes", "0082_central_notificacoes", "0083_chamado_conhecimento", "0084_onboarding_pessoal", "0085_governanca_setor", "0086_wiki_editores", "0087_wiki_revisoes", "0088_wiki_atualizacoes", "0089_wiki_avisos", "0090_superusuario_do_setor_ti", "0091_ordem_dos_cards_do_inicio", "0092_responder_mensagem_no_chat"]);
    assert.deepEqual(await migrar(banco), []);

    const tabelas = await nomesDasTabelasSqlite(banco);
    for (const t of TABELAS) assert.ok(tabelas.includes(t), `falta a tabela ${t}`);

    const grupos = (await banco.consultar("SELECT name FROM auth_group ORDER BY name")).map((g) => g.name);
    assert.deepEqual(grupos, [...GRUPOS].sort());
    await banco.fechar();
  });

  test("inserir devolve o id, e booleano e undefined viram 0/1 e NULL", async () => {
    const banco = new BancoSqlite(":memory:");
    await migrar(banco);
    const id = await banco.inserir("core_responsavel", {
      nome: "Thais", area: "", ativo: true, atualizado_em: "2026-09-25 10:00:00.000000", usuario_id: undefined,
    });
    assert.equal(id, 1);
    const linha = await banco.um("SELECT ativo, usuario_id FROM core_responsavel WHERE id = ?", [id]);
    assert.deepEqual(linha, { ativo: 1, usuario_id: null });
    await banco.fechar();
  });

  test("a restricao de unico e respeitada", async () => {
    const banco = new BancoSqlite(":memory:");
    await migrar(banco);
    const dados = { nome: "Erick", area: "", ativo: 1, atualizado_em: "2026-09-25 10:00:00.000000" };
    await banco.inserir("core_responsavel", dados);
    await assert.rejects(banco.inserir("core_responsavel", dados), /UNIQUE/);
    await banco.fechar();
  });
});

describe("SQLite: o quadro antigo de demandas", () => {
  test("a arte de antes vira anexo (0002), e o quadro antigo sai inteiro na 0007", async () => {
    const banco = new BancoSqlite(":memory:");
    // Um banco parado na 0001, com uma demanda com arte e outra sem.
    await banco.transacao((tx) => MIGRACOES[0].aplicar(tx));
    await banco.executarDdl(["CREATE TABLE migracoes_node (id varchar(100) PRIMARY KEY, aplicada_em datetime NOT NULL)"]);
    await banco.executar("INSERT INTO migracoes_node VALUES ('0001_base', '2026-01-01 00:00:00')");
    const linha = { canal: "", etapa: "backlog", prioridade: "media", observacoes: "", trello_card_id: "", criado_em: "2026-09-01 10:00:00.000000", atualizado_em: "2026-09-02 10:00:00.000000" };
    const comArte = await banco.inserir("core_demanda", { ...linha, titulo: "Com arte", imagem: "demandas/2026/09/a.png" });
    await banco.inserir("core_demanda", { ...linha, titulo: "Sem arte", imagem: "" });

    await banco.transacao((tx) => MIGRACOES[1].aplicar(tx));
    await banco.executar("INSERT INTO migracoes_node VALUES ('0002_anexos', '2026-01-01 00:00:00')");
    const anexos = await banco.consultar("SELECT demanda_id, arquivo FROM core_anexo");
    assert.deepEqual(anexos, [{ demanda_id: comArte, arquivo: "demandas/2026/09/a.png" }]);
    assert.equal((await banco.um("SELECT imagem FROM core_demanda WHERE id = ?", [comArte])).imagem, "demandas/2026/09/a.png");

    // 05/10/2026: as Demandas recomecam do zero, como quadros de cada conta.
    assert.deepEqual(await migrar(banco), ["0003_imagens_da_agenda", "0004_sem_21live_e_novelinhas", "0005_foto_e_lider_da_equipe", "0006_biografia_da_equipe", "0007_quadros_pessoais", "0008_pedidos_de_acesso", "0009_equipes_e_configuracao", "0010_capas_de_projeto", "0011_agenda_compartilhada", "0012_esteira", "0013_mural_e_chat", "0014_chat_rico_e_notificacoes", "0015_conversas_apagaveis", "0016_grupos_do_chat", "0017_capa_de_influenciador", "0018_demandas_completas", "0019_visao_pessoal", "0020_esteiras_por_projeto", "0021_organizacao_dos_quadros", "0022_midias_trello", "0023_abas_por_equipe", "0024_agenda_conjunta", "0025_chat_fixadas", "0026_push_e_demandas_no_sino", "0027_mural_carrossel", "0028_ajuste_de_imagem", "0029_alcance_por_equipe", "0030_arquivos_anexados", "0031_chat_arquivadas", "0032_equipe_sem_lider", "0033_equipe_edita_mural", "0034_areas_de_trabalho", "0035_tipo_da_demanda", "0036_pesquisa_anonima", "0037_pesquisa_observacoes_plano", "0038_percepcoes_da_pesquisa", "0039_obstaculos_na_pesquisa", "0040_senha_inicial_provisoria", "0041_grupos_com_participacao_explicita", "0042_chamados_ti", "0043_expansao_corporativa", "0044_organograma_delegado", "0045_reunioes_agendadas", "0046_chat_setores_fixos", "0047_agenda_reunioes_equipes", "0048_gestao_sessoes", "0049_mfa_totp", "0050_dispositivos_reconhecidos", "0052_meet_links_externos", "0053_meet_historico_apresentacoes", "0054_meet_convites_ampliaveis", "0055_meet_biblioteca_quadros", "0056_meet_biblioteca_apresentacoes", "0057_meet_biblioteca_individual", "0058_meet_originais", "0059_meet_seguranca_eventos", "0060_meet_originais_cifra", "0061_agenda_grupos", "0062_google_agenda_oauth", "0063_apple_agenda_assinatura", "0064_agenda_confirmacoes", "0065_agenda_lembretes", "0066_agenda_aniversarios", "0067_corp_processos", "0068_corp_conhecimento", "0069_ti_atendimento", "0070_ti_qualidade", "0071_insights_tv", "0072_automacoes_base", "0073_demandas_recorrentes", "0074_lembretes_corporativos", "0075_reunioes_remover_agenda", "0076_ti_escalonamento", "0077_corp_aprovacao_etapas", "0078_corp_notificacoes", "0079_auditoria_corporativa", "0080_wikizen_estrutura", "0081_dependencias_cartoes", "0082_central_notificacoes", "0083_chamado_conhecimento", "0084_onboarding_pessoal", "0085_governanca_setor", "0086_wiki_editores", "0087_wiki_revisoes", "0088_wiki_atualizacoes", "0089_wiki_avisos", "0090_superusuario_do_setor_ti", "0091_ordem_dos_cards_do_inicio", "0092_responder_mensagem_no_chat"]);
    const tabelas = await nomesDasTabelasSqlite(banco);
    for (const velha of ["core_demanda", "core_anexo", "core_movimento"]) assert.ok(!tabelas.includes(velha), `${velha} devia ter saido`);
    assert.ok(tabelas.includes("core_cartao"));
    await banco.fechar();
  });
});

describe("SQLite: transacoes", () => {
  test("rollback desfaz o que foi feito dentro dela", async () => {
    const banco = new BancoSqlite(":memory:");
    await migrar(banco);
    await assert.rejects(
      banco.transacao(async (tx) => {
        await tx.inserir("auth_group", { name: "Temporario" });
        throw new Error("falhou no meio");
      }),
      /falhou no meio/,
    );
    assert.equal(await banco.um("SELECT id FROM auth_group WHERE name = 'Temporario'"), undefined);
    await banco.fechar();
  });

  test("comando de outra requisicao nao entra na transacao aberta", async () => {
    const banco = new BancoSqlite(":memory:");
    await migrar(banco);

    // A transacao insere, espera um pouco (deixando outras tarefas rodarem) e
    // desfaz. Enquanto isso, "de fora", alguem grava outro grupo. Sem a fila,
    // o ROLLBACK levaria o grupo do outro junto.
    const dentro = banco
      .transacao(async (tx) => {
        await tx.inserir("auth_group", { name: "DaTransacao" });
        await new Promise((ok) => setTimeout(ok, 40));
        throw new Error("desfaz");
      })
      .catch(() => "desfeita");

    await new Promise((ok) => setTimeout(ok, 5));
    const fora = banco.inserir("auth_group", { name: "DeFora" });

    assert.equal(await dentro, "desfeita");
    await fora;

    const nomes = (await banco.consultar("SELECT name FROM auth_group")).map((g) => g.name);
    assert.ok(nomes.includes("DeFora"), "o grupo gravado de fora sobreviveu");
    assert.ok(!nomes.includes("DaTransacao"), "o da transacao foi desfeito");
    await banco.fechar();
  });

  test("duas transacoes seguidas nao se misturam", async () => {
    const banco = new BancoSqlite(":memory:");
    await migrar(banco);
    const ordem = [];
    const uma = (nome, espera) =>
      banco.transacao(async (tx) => {
        ordem.push(`${nome}:começa`);
        await new Promise((ok) => setTimeout(ok, espera));
        await tx.inserir("auth_group", { name: nome });
        ordem.push(`${nome}:termina`);
      });
    await Promise.all([uma("A", 30), uma("B", 1)]);
    assert.deepEqual(ordem, ["A:começa", "A:termina", "B:começa", "B:termina"]);
    await banco.fechar();
  });
});

describe("SQLite: adoção de banco Django legado sintético", () => {
  test("preserva contas, hashes, grupos e vínculos e cria o esquema novo sem depender de dados reais", async () => {
    const pasta = mkdtempSync(path.join(os.tmpdir(), "central-legado-"));
    const arquivo = path.join(pasta, "legado.sqlite3");
    let banco;
    try {
      banco = new BancoSqlite(arquivo);
      // Fixture independente: apenas o núcleo de autenticação do Django, antes
      // das migrações Node. Nenhum banco, segredo ou conta real é utilizado.
      await banco.executarDdl([
        "CREATE TABLE django_migrations (id integer PRIMARY KEY AUTOINCREMENT, app varchar(255) NOT NULL, name varchar(255) NOT NULL, applied datetime NOT NULL)",
        "CREATE TABLE auth_group (id integer PRIMARY KEY AUTOINCREMENT, name varchar(150) NOT NULL UNIQUE)",
        "CREATE TABLE auth_user (id integer PRIMARY KEY AUTOINCREMENT, password varchar(128) NOT NULL, last_login datetime NULL, is_superuser bool NOT NULL, username varchar(150) NOT NULL UNIQUE, last_name varchar(150) NOT NULL, email varchar(254) NOT NULL, is_staff bool NOT NULL, is_active bool NOT NULL, date_joined datetime NOT NULL, first_name varchar(150) NOT NULL)",
        "CREATE TABLE auth_user_groups (id integer PRIMARY KEY AUTOINCREMENT, user_id integer NOT NULL REFERENCES auth_user(id), group_id integer NOT NULL REFERENCES auth_group(id), UNIQUE(user_id,group_id))"
      ]);
      await banco.inserir("django_migrations", { app: "auth", name: "0001_initial", applied: "2026-01-01 00:00:00" });
      const grupo = await banco.inserir("auth_group", { id: 17, name: "Marketing" });
      await banco.inserir("auth_group", { id: 23, name: "Grupo legado fictício" });
      for (const [id, username, ativo] of [[41, "legado_teste", 1], [42, "legado_inativo", 0]]) {
        await banco.inserir("auth_user", { id, username, password: "!hash-ficticio-" + id, last_login: null,
          is_superuser: 0, last_name: "Fixture", email: username + "@example.invalid",
          is_staff: 0, is_active: ativo, date_joined: "2026-01-01 00:00:00", first_name: "Teste" });
        await banco.inserir("auth_user_groups", { user_id: id, group_id: grupo });
      }
      const consultarAntes = async () => ({
        usuarios: await banco.consultar("SELECT * FROM auth_user ORDER BY id"),
        grupos: await banco.consultar("SELECT * FROM auth_group WHERE id IN (17,23) ORDER BY id"),
        vinculos: await banco.consultar("SELECT * FROM auth_user_groups ORDER BY id"),
        django: await banco.consultar("SELECT * FROM django_migrations ORDER BY id"),
      });
      const antes = await consultarAntes();
      assert.equal(antes.usuarios.length, 2);
      assert.equal(antes.vinculos.length, 2);
      await banco.fechar();
      banco = new BancoSqlite(arquivo);
      const aplicadas = await migrar(banco);
      assert.deepEqual(aplicadas, MIGRACOES.map(m => m.id));
      const depois = await consultarAntes();
      // Migrações acrescentam colunas em auth_user; compare os campos legados.
      assert.deepEqual(depois.usuarios.map(u => Object.fromEntries(Object.keys(antes.usuarios[0]).map(k => [k, u[k]]))), antes.usuarios);
      assert.deepEqual(depois.grupos, antes.grupos);
      assert.deepEqual(depois.vinculos, antes.vinculos);
      assert.deepEqual(depois.django, antes.django);
      const tabelas = await nomesDasTabelasSqlite(banco);
      for (const tabela of [...TABELAS, "migracoes_node", "django_migrations", "core_ti_chamado"]) {
        assert.ok(tabelas.includes(tabela), "falta " + tabela);
      }
      assert.deepEqual(await banco.consultar("SELECT id FROM auth_group WHERE name = 'Marketing'"), [{ id: 17 }]);
      assert.deepEqual(await migrar(banco), []);
      assert.deepEqual(await consultarAntes(), depois);
      assert.deepEqual(await banco.consultar("PRAGMA foreign_key_check"), []);
    } finally {
      try { await banco?.fechar(); } finally { rmSync(pasta, { recursive: true, force: true }); }
    }
  });
});

describe("abrirBanco", () => {
  test("le a DATABASE_URL", () => {
    const raiz = path.join(os.tmpdir(), "raiz");
    assert.equal(arquivoSqliteDe("sqlite:///dados.sqlite3", raiz), path.join(raiz, "dados.sqlite3"));
    assert.equal(arquivoSqliteDe("sqlite:////var/dados.sqlite3", raiz), "/var/dados.sqlite3");
    assert.equal(arquivoSqliteDe("sqlite:///C:/pasta/dados.sqlite3", raiz), "C:/pasta/dados.sqlite3");
    assert.equal(arquivoSqliteDe(":memory:", raiz), ":memory:");
    assert.throws(() => abrirBanco("mysql://x", raiz), /nao reconhecida/);
  });
});

describe("PostgreSQL (simulado por pg-mem)", () => {
  function novoBanco() {
    const { Pool } = newDb().adapters.createPg();
    const pool = new Pool();
    const conectar = pool.connect.bind(pool);
    // Limitação isolada do pg-mem: ADD COLUMN com CHECK nesta tabela de
    // chave composta lança "Corrupted alias". O DDL de produção permanece
    // intacto; o CHECK é exercitado no SQLite e PostgreSQL real em wiki-revisao.
    pool.connect = async () => {
      const cliente = await conectar();
      const consultar = cliente.query.bind(cliente);
      cliente.query = (sql, ...args) => consultar(
        sql === "ALTER TABLE core_zen_conhecimento_versao ADD COLUMN restaurada_de integer CHECK(restaurada_de>0)"
          ? "ALTER TABLE core_zen_conhecimento_versao ADD COLUMN restaurada_de integer"
          : sql,
        ...args,
      );
      return cliente;
    };
    return new BancoPostgres(pool);
  }

  test("as marcas ? viram $1, $2...", () => {
    assert.equal(numerarMarcas("SELECT * FROM t WHERE a = ? AND b > ?"), "SELECT * FROM t WHERE a = $1 AND b > $2");
  });

  test("a migracao roda e cria os grupos", async () => {
    const banco = novoBanco();
    // Uma vez so: o pg-mem recusa CREATE TABLE IF NOT EXISTS quando a tabela ja
    // existe (o PostgreSQL de verdade aceita). A idempotencia fica coberta no SQLite.
    assert.deepEqual(await migrar(banco), ["0001_base", "0002_anexos", "0003_imagens_da_agenda", "0004_sem_21live_e_novelinhas", "0005_foto_e_lider_da_equipe", "0006_biografia_da_equipe", "0007_quadros_pessoais", "0008_pedidos_de_acesso", "0009_equipes_e_configuracao", "0010_capas_de_projeto", "0011_agenda_compartilhada", "0012_esteira", "0013_mural_e_chat", "0014_chat_rico_e_notificacoes", "0015_conversas_apagaveis", "0016_grupos_do_chat", "0017_capa_de_influenciador", "0018_demandas_completas", "0019_visao_pessoal", "0020_esteiras_por_projeto", "0021_organizacao_dos_quadros", "0022_midias_trello", "0023_abas_por_equipe", "0024_agenda_conjunta", "0025_chat_fixadas", "0026_push_e_demandas_no_sino", "0027_mural_carrossel", "0028_ajuste_de_imagem", "0029_alcance_por_equipe", "0030_arquivos_anexados", "0031_chat_arquivadas", "0032_equipe_sem_lider", "0033_equipe_edita_mural", "0034_areas_de_trabalho", "0035_tipo_da_demanda", "0036_pesquisa_anonima", "0037_pesquisa_observacoes_plano", "0038_percepcoes_da_pesquisa", "0039_obstaculos_na_pesquisa", "0040_senha_inicial_provisoria", "0041_grupos_com_participacao_explicita", "0042_chamados_ti", "0043_expansao_corporativa", "0044_organograma_delegado", "0045_reunioes_agendadas", "0046_chat_setores_fixos", "0047_agenda_reunioes_equipes", "0048_gestao_sessoes", "0049_mfa_totp", "0050_dispositivos_reconhecidos", "0052_meet_links_externos", "0053_meet_historico_apresentacoes", "0054_meet_convites_ampliaveis", "0055_meet_biblioteca_quadros", "0056_meet_biblioteca_apresentacoes", "0057_meet_biblioteca_individual", "0058_meet_originais", "0059_meet_seguranca_eventos", "0060_meet_originais_cifra", "0061_agenda_grupos", "0062_google_agenda_oauth", "0063_apple_agenda_assinatura", "0064_agenda_confirmacoes", "0065_agenda_lembretes", "0066_agenda_aniversarios", "0067_corp_processos", "0068_corp_conhecimento", "0069_ti_atendimento", "0070_ti_qualidade", "0071_insights_tv", "0072_automacoes_base", "0073_demandas_recorrentes", "0074_lembretes_corporativos", "0075_reunioes_remover_agenda", "0076_ti_escalonamento", "0077_corp_aprovacao_etapas", "0078_corp_notificacoes", "0079_auditoria_corporativa", "0080_wikizen_estrutura", "0081_dependencias_cartoes", "0082_central_notificacoes", "0083_chamado_conhecimento", "0084_onboarding_pessoal", "0085_governanca_setor", "0086_wiki_editores", "0087_wiki_revisoes", "0088_wiki_atualizacoes", "0089_wiki_avisos", "0090_superusuario_do_setor_ti", "0091_ordem_dos_cards_do_inicio", "0092_responder_mensagem_no_chat"]);
    const grupos = (await banco.consultar("SELECT name FROM auth_group ORDER BY name")).map((g) => g.name);
    assert.deepEqual(grupos, [...GRUPOS].sort());
  });

  test("inserir, consultar e atualizar", async () => {
    const banco = novoBanco();
    await migrar(banco);
    const id = await banco.inserir("core_responsavel", {
      nome: "Thais", area: "Design", ativo: true, atualizado_em: "2026-09-25 10:00:00.000000",
    });
    assert.equal(typeof id, "number");

    const linha = await banco.um("SELECT nome, ativo FROM core_responsavel WHERE id = ?", [id]);
    assert.deepEqual(linha, { nome: "Thais", ativo: 1 });

    const r = await banco.executar("UPDATE core_responsavel SET area = ? WHERE id = ?", ["Video", id]);
    assert.equal(r.alterados, 1);
    assert.equal((await banco.um("SELECT area FROM core_responsavel WHERE id = ?", [id])).area, "Video");
  });

  // O pg-mem ignora ROLLBACK (mesmo num cliente puro, sem este codigo), entao
  // nao da para conferir o efeito. O que se confere aqui e o que o adaptador
  // manda: BEGIN, os comandos, e COMMIT ou ROLLBACK conforme o resultado.
  test("a transacao manda BEGIN e COMMIT, ou BEGIN e ROLLBACK se der erro", async () => {
    const { Pool } = newDb().adapters.createPg();
    const pool = new Pool();
    const enviados = [];
    const conectar = pool.connect.bind(pool);
    pool.connect = async () => {
      const cliente = await conectar();
      if (cliente.espionado) return cliente; // o pg-mem devolve sempre o mesmo objeto
      cliente.espionado = true;
      const consultar = cliente.query.bind(cliente);
      let dentro = false; // o query do pg-mem chama a si mesmo
      cliente.query = (sql, ...resto) => {
        if (!dentro) enviados.push(String(sql).split(" ")[0]);
        const estava = dentro;
        dentro = true;
        try {
          return consultar(sql, ...resto);
        } finally {
          dentro = estava;
        }
      };
      return cliente;
    };
    const banco = new BancoPostgres(pool);
    await banco.executarDdl(["CREATE TABLE t (id SERIAL PRIMARY KEY, v text)"]);

    await banco.transacao((tx) => tx.executar("INSERT INTO t (v) VALUES (?)", ["a"]));
    assert.deepEqual(enviados, ["BEGIN", "INSERT", "COMMIT"]);

    enviados.length = 0;
    await assert.rejects(
      banco.transacao(async (tx) => {
        await tx.executar("INSERT INTO t (v) VALUES (?)", ["b"]);
        throw new Error("desfaz");
      }),
      /desfaz/,
    );
    assert.deepEqual(enviados, ["BEGIN", "INSERT", "ROLLBACK"]);
  });

  // O pg-pool emite "error" no proprio pool quando uma conexao ociosa cai. Sem ouvinte,
  // o EventEmitter lanca e o processo morre: o adaptador precisa ouvir e seguir.
  test("conexao ociosa que cai nao derruba o processo, e o log nao leva a mensagem do driver", (t) => {
    const pool = new EventEmitter();
    const registros = t.mock.method(console, "error", () => {});
    new BancoPostgres(pool);
    assert.equal(pool.listenerCount("error"), 1);
    const erro = Object.assign(new Error("getaddrinfo ENOTFOUND banco.interno.exemplo"), { code: "ENOTFOUND" });
    assert.doesNotThrow(() => pool.emit("error", erro));
    assert.equal(registros.mock.callCount(), 1);
    const linha = String(registros.mock.calls[0].arguments[0]);
    assert.match(linha, /ENOTFOUND/);
    assert.doesNotMatch(linha, /banco\.interno/);
  });
});
