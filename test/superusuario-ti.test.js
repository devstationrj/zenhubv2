// O setor de T.I. mantém o portal: quem está nele é superusuário e vê todos os setores
// (backend/dominio/superusuario-setor.js e `pleno` em corporativo.js). Sair do setor tira
// o nível; conta de socorro e conta de TV não entram na regra.

import assert from "node:assert/strict";
import { test } from "node:test";

import { BancoSqlite } from "../backend/banco/sqlite.js";
import { migrar, MIGRACOES } from "../backend/banco/migracoes.js";
import { carregarUsuario, criarUsuario } from "../backend/dominio/contas.js";
import { salvarEquipe } from "../backend/dominio/equipes.js";
import { salvarPessoaComConta, transferirConta } from "../backend/dominio/pessoas.js";
import { aplicarRegraDoSetor, superusuariaPeloSetor } from "../backend/dominio/superusuario-setor.js";
import { subir } from "./apoio-web.js";

const ROTA = "/administracao/perfis-setoriais/";
const nivel = async (banco, id) => {
  const u = await carregarUsuario(banco, id);
  return { superusuario: u.is_superuser, peloSetor: await superusuariaPeloSetor(banco, id) };
};

test("entrar em T.I. faz da conta um superusuário que vê todos os setores; sair do setor tira o nível", async (t) => {
  const s = await subir();
  t.after(() => s.encerrar());
  const socorro = await s.criarConta("ti-socorro", "Administracao", { superusuario: true, pessoa: "ti-socorro" });
  const ana = await s.criarConta("ti-ana", "Marketing", { pessoa: "ti-ana" });
  const admin = s.navegador();
  await admin.entrar("ti-socorro");
  const daAna = s.navegador();
  await daAna.entrar("ti-ana");
  assert.equal((await daAna.get("/administracao/")).status, 403, "antes: não administra");
  assert.equal((await admin.get(ROTA)).status, 200);

  assert.equal((await admin.post(ROTA, { usuario_id: String(ana), setor: "ti", papel: "colaborador" })).status, 303);
  assert.deepEqual(await nivel(s.banco, ana), { superusuario: true, peloSetor: true });
  const eventos = (await s.banco.consultar("SELECT evento FROM core_auditoria WHERE alvo_id = ? ORDER BY id", [ana])).map((e) => e.evento);
  assert.deepEqual(eventos, ["perfil_setorial_alterado", "superusuario_por_setor_concedido"], "a concessão fica na trilha de auditoria");

  // A troca de setor derruba a sessão: o nível novo vale a partir do próximo login.
  await daAna.entrar("ti-ana");
  assert.equal((await daAna.get("/administracao/")).status, 200, "administra o portal");
  assert.match((await daAna.get("/trabalho/")).texto, /Visão corporativa/, "vê as demandas de todos os setores");
  assert.match((await admin.get(ROTA)).texto, /ti-ana/, "continua na tela, que é o caminho para tirá-la do setor");

  assert.equal((await admin.post(ROTA, { usuario_id: String(ana), setor: "financeiro", papel: "colaborador" })).status, 303);
  assert.deepEqual(await nivel(s.banco, ana), { superusuario: false, peloSetor: false });
  assert.equal((await s.banco.um("SELECT evento FROM core_auditoria WHERE alvo_id = ? ORDER BY id DESC LIMIT 1", [ana])).evento, "superusuario_por_setor_retirado");
  await daAna.entrar("ti-ana");
  assert.equal((await daAna.get("/administracao/")).status, 403, "fora de T.I., volta ao que era");
  assert.doesNotMatch((await daAna.get("/trabalho/")).texto, /Visão corporativa/);
  assert.deepEqual(await nivel(s.banco, socorro), { superusuario: true, peloSetor: false }, "quem concedeu não muda");
});

test("só um superusuário põe alguém em T.I.: administrador comum não cria superusuários pelo setor", async (t) => {
  const s = await subir();
  t.after(() => s.encerrar());
  await s.criarConta("ti-adm-comum", "Administracao", { pessoa: "ti-adm-comum" });
  const alvo = await s.criarConta("ti-alvo", "Marketing", { pessoa: "ti-alvo" });
  const comum = s.navegador();
  await comum.entrar("ti-adm-comum");
  assert.equal((await comum.get("/administracao/")).status, 200, "administra, mas não é superusuário");
  assert.equal((await comum.post(ROTA, { usuario_id: String(alvo), setor: "ti", papel: "colaborador" })).status, 403);
  assert.deepEqual(await nivel(s.banco, alvo), { superusuario: false, peloSetor: false });

  // A criação de conta já com setor (homologação) tem a mesma trava, no domínio.
  const pessoa = (await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [alvo])).id;
  const equipe = (await salvarEquipe(s.banco, { nome: "TI da trava", cor: "azul", lider: pessoa, membros: [pessoa] })).id;
  const nova = (usuario) => ({ nome: usuario, area: "", ativo: true, usuario, email: "", nivel: "Marketing", senha: "Senha-Forte-2026!", setor_corporativo: "ti", equipe_homologacao: String(equipe) });
  await assert.rejects(salvarPessoaComConta(s.banco, nova("ti-sem-aval"), null), { status: 403 });
  assert.ok(!(await s.banco.um("SELECT id FROM auth_user WHERE username = ?", ["ti-sem-aval"])), "nada foi criado");
  const criada = await salvarPessoaComConta(s.banco, nova("ti-com-aval"), null, { atorSuperusuario: true });
  assert.deepEqual(await nivel(s.banco, criada.contaId), { superusuario: true, peloSetor: true });
});

test("conta de socorro segue superusuária fora de T.I.; conta de TV nunca é promovida", async (t) => {
  const s = await subir();
  t.after(() => s.encerrar());
  const perfil = (id, setor) => s.banco.executar(
    "INSERT INTO core_corp_perfil(usuario_id,setor,papel) VALUES (?,?,'colaborador') ON CONFLICT(usuario_id) DO UPDATE SET setor=excluded.setor", [id, setor]);

  const socorro = await s.criarConta("ti-raiz", "Administracao", { superusuario: true });
  await perfil(socorro, "ti");
  assert.equal(await aplicarRegraDoSetor(s.banco, socorro), null);
  await perfil(socorro, "financeiro");
  assert.equal(await aplicarRegraDoSetor(s.banco, socorro), null);
  assert.deepEqual(await nivel(s.banco, socorro), { superusuario: true, peloSetor: false }, "a de socorro não depende do setor");

  const tv = await s.criarConta("ti-tv", "Marketing");
  await perfil(tv, "ti");
  await s.banco.inserir("core_insights_tv", { usuario_id: tv, setor: "ti", ativo: 0, atualizado_em: "2026-12-17T10:00:00.000Z" }, { retorno: null });
  assert.equal(await aplicarRegraDoSetor(s.banco, tv), null);
  assert.deepEqual(await nivel(s.banco, tv), { superusuario: false, peloSetor: false }, "nem a TV revogada volta com privilégio");

  // Transferir a conta leva o setor junto; o nível acompanha o setor em que a conta fica.
  const sai = await s.criarConta("ti-sai", "Marketing", { pessoa: "ti-sai" });
  const fica = await s.criarConta("ti-fica", "Marketing", { pessoa: "ti-fica" });
  await perfil(sai, "ti");
  assert.equal(await aplicarRegraDoSetor(s.banco, sai), "promovida");
  await perfil(fica, "financeiro");
  await transferirConta(s.banco, { de: "ti-sai", para: "ti-fica" });
  assert.equal((await s.banco.um("SELECT setor FROM core_corp_perfil WHERE usuario_id = ?", [fica])).setor, "financeiro");
  assert.deepEqual(await nivel(s.banco, fica), { superusuario: false, peloSetor: false }, "ficou no Financeiro: não herda o nível de T.I.");
});

test("migração 0090: quem já estava em T.I. vira superusuário; TV e os outros setores ficam como estavam", async () => {
  const banco = new BancoSqlite(":memory:");
  try {
    const agora = "2026-12-17 10:00:00.000000";
    await banco.executarDdl(["CREATE TABLE migracoes_node (id varchar(100) PRIMARY KEY, aplicada_em datetime NOT NULL)"]);
    for (const m of MIGRACOES.filter((m) => m.id < "0090")) {
      await banco.transacao((tx) => m.aplicar(tx));
      await banco.inserir("migracoes_node", { id: m.id, aplicada_em: agora }, { retorno: null });
    }
    const conta = async (username, setor, { superusuario = false, tv = false } = {}) => {
      const id = await criarUsuario(banco, { username, senhaHash: "hash-teste", grupo: "Marketing", superusuario });
      if (setor) await banco.executar("INSERT INTO core_corp_perfil(usuario_id,setor,papel) VALUES (?,?,'colaborador')", [id, setor]);
      if (tv) await banco.inserir("core_insights_tv", { usuario_id: id, setor, ativo: 1, atualizado_em: agora }, { retorno: null });
      return id;
    };
    const deTi = await conta("m-ti", "ti");
    const gestorTi = await conta("m-ti-socorro", "ti", { superusuario: true });
    const tvTi = await conta("m-ti-tv", "ti", { tv: true });
    const financeiro = await conta("m-fin", "financeiro");
    const semPerfil = await conta("m-sem", null);

    assert.equal((await migrar(banco))[0], "0090_superusuario_do_setor_ti");
    assert.deepEqual(await nivel(banco, deTi), { superusuario: true, peloSetor: true });
    assert.deepEqual(await nivel(banco, gestorTi), { superusuario: true, peloSetor: false }, "a de socorro não é marcada");
    for (const id of [tvTi, financeiro, semPerfil]) assert.deepEqual(await nivel(banco, id), { superusuario: false, peloSetor: false });
    assert.deepEqual(await migrar(banco), []);
  } finally {
    await banco.fechar?.();
  }
});
