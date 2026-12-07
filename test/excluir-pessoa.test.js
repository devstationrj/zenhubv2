// Excluir pessoa e conta pela Administracao (05/11/2026), e a conta sem equipe que nao
// ve aba nenhuma ate entrar numa.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as quadros from "../backend/dominio/quadros.js";
import { subir } from "./apoio-web.js";

let app;
let admin;
let dono;
let ids = {};

const conta = (login) => app.banco.um("SELECT * FROM auth_user WHERE username = ?", [login]);
const pessoa = (nome) => app.banco.um("SELECT * FROM core_responsavel WHERE nome = ?", [nome]);
const n = async (sql, p = []) => Number((await app.banco.um(sql, p)).n);

before(async () => {
  app = await subir({ equipeAutomatica: false });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin da Silva" });
  ids.dono = await app.criarConta("dono", null, { superusuario: true, pessoa: "Dono do Painel" });
  ids.ana = await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  ids.bia = await app.criarConta("bia", "Marketing", { pessoa: "Bia Rocha" });
  ids.solta = await app.criarConta("solta", "Marketing", { pessoa: "Pessoa Solta" });
  ids.equipe = await app.equipeDeTeste("Marketing", ["ana", "bia", "admin"], { lider: "ana" });
  admin = app.navegador(); await admin.entrar("admin");
  dono = app.navegador(); await dono.entrar("dono");
});
after(() => app.encerrar());

describe("conta sem equipe", () => {
  test("nao ve aba nenhuma, nem o Mural; a raiz cai no perfil, que explica; senha continua", async () => {
    const solta = app.navegador(); await solta.entrar("solta");
    assert.equal((await solta.get("/")).local, "/contas/perfil/");
    for (const caminho of ["/chamados/", "/mural/", "/agenda/", "/demandas/", "/chat/", "/metricas/", "/equipe/", "/projetos/"]) {
      assert.equal((await solta.get(caminho)).status, 404, caminho);
    }
    const perfil = await solta.get("/contas/perfil/");
    assert.equal(perfil.status, 200);
    assert.ok(perfil.texto.includes("ainda não está em uma equipe"));
    assert.ok(!perfil.texto.includes('href="/mural/"'), "o menu nao oferece aba nenhuma");
    assert.equal((await solta.get("/contas/senha/")).local, "/contas/sessoes/#senha");
    assert.equal((await solta.get("/contas/sessoes/")).status, 200);
    // Quem administra nao depende de equipe.
    const semEquipe = await app.banco.um("SELECT 1 AS um FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id WHERE r.usuario_id = ?", [ids.dono]);
    assert.ok(!semEquipe);
    assert.equal((await dono.get("/mural/")).status, 200);
  });

  test("entrou numa equipe: as abas abrem", async () => {
    const solta = app.navegador(); await solta.entrar("solta");
    const p = await pessoa("Pessoa Solta");
    await app.banco.inserir("core_equipemembro", { equipe_id: ids.equipe, pessoa_id: p.id });
    assert.equal((await solta.get("/mural/")).status, 200);
    assert.equal((await solta.get("/agenda/")).status, 200);
    assert.ok(!(await solta.get("/contas/perfil/")).texto.includes("ainda não está em uma equipe"));
    await app.banco.executar("DELETE FROM core_equipemembro WHERE pessoa_id = ?", [p.id]);
  });
});

describe("excluir pessoa e conta", () => {
  test("ninguem apaga a si mesmo; administrador comum nao apaga superusuario", async () => {
    const eu = await pessoa("Admin da Silva");
    assert.equal((await admin.post(`/administracao/${eu.id}/excluir/`)).status, 403);
    const chefe = await pessoa("Dono do Painel");
    assert.equal((await admin.get(`/administracao/${chefe.id}/excluir/`)).status, 403);
    assert.equal((await admin.post(`/administracao/${chefe.id}/excluir/`)).status, 403);
    assert.ok(await conta("dono"));
    assert.equal((await admin.get("/administracao/99999/excluir/")).status, 404);
  });

  test("a tela de confirmar diz o que vai junto; o POST apaga conta, quadros, mensagens e vinculos, e preserva o resto", async () => {
    const gravar = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
    const quadroDaAna = await gravar.criarQuadro({ id: ids.ana }, "Quadro da Ana");
    const quadroDaBia = await gravar.criarQuadro({ id: ids.bia }, "Quadro da Bia");
    const listaDaBia = (await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [quadroDaBia])).id;
    // Um cartao que a Ana criou no quadro da Bia fica, sem autor.
    const cartao = await app.banco.inserir("core_cartao", { lista_id: listaDaBia, titulo: "Feito pela Ana", tipo: "demanda", texto: "", prazo: null, prioridade: "media", concluida: 0, cor: "amarelo", posicao: 0, imagem: "", criado_por_id: ids.ana, responsavel_id: ids.ana, criado_em: "2026-01-01 00:00:00.000000", atualizado_em: "2026-01-01 00:00:00.000000" });
    const geral = (await app.banco.um("SELECT id FROM core_conversa WHERE tipo = 'geral'")).id;
    const agora = "2026-01-01 00:00:00.000000";
    const daAna = await app.banco.inserir("core_mensagem", { conversa_id: geral, usuario_id: ids.ana, texto: "oi da ana", criado_em: agora, tipo: "texto", arquivo: "", nome_arquivo: "", tamanho: 0 });
    const daBia = await app.banco.inserir("core_mensagem", { conversa_id: geral, usuario_id: ids.bia, texto: "oi da bia", criado_em: agora, tipo: "texto", arquivo: "", nome_arquivo: "", tamanho: 0 });
    await app.banco.inserir("core_reacao", { mensagem_id: daBia, usuario_id: ids.ana, emoji: "👍" });
    await app.banco.inserir("core_reacao", { mensagem_id: daAna, usuario_id: ids.bia, emoji: "❤️" });
    const pAna = await pessoa("Ana Lima");
    await app.banco.inserir("core_itemagenda", { titulo: "Reunião da Ana", data: "2026-02-01", hora: null, tipo: "reuniao", canal: "", observacoes: "", mlabs_post_id: "", responsavel_id: pAna.id, visibilidade: "pessoal", atualizado_em: agora });

    const tela = await admin.get(`/administracao/${pAna.id}/excluir/`);
    assert.equal(tela.status, 200);
    assert.match(tela.texto, /Ana Lima/);
    assert.match(tela.texto, /<b>1<\/b> quadro/);
    assert.match(tela.texto, /<b>1<\/b> mensagem/);
    assert.match(tela.texto, /prefira <b>Bloquear<\/b>/);

    const lista = (await admin.get("/administracao/")).texto;
    assert.ok(lista.includes(`/administracao/${pAna.id}/excluir/`), "o botao Excluir na lista");

    const r = await admin.post(`/administracao/${pAna.id}/excluir/`);
    assert.equal(r.status, 302);
    assert.ok(!(await conta("ana")));
    assert.ok(!(await pessoa("Ana Lima")));
    assert.ok(!(await app.banco.um("SELECT id FROM core_quadro WHERE id = ?", [quadroDaAna])), "o quadro dela some");
    assert.ok(await app.banco.um("SELECT id FROM core_quadro WHERE id = ?", [quadroDaBia]), "o da Bia fica");
    assert.ok(!(await app.banco.um("SELECT id FROM core_mensagem WHERE id = ?", [daAna])), "a mensagem dela some");
    assert.ok(await app.banco.um("SELECT id FROM core_mensagem WHERE id = ?", [daBia]), "a da Bia fica");
    assert.equal(await n("SELECT COUNT(*) AS n FROM core_reacao"), 0, "as reacoes dela e as reacoes a mensagens dela somem");
    const c = await app.banco.um("SELECT criado_por_id, responsavel_id FROM core_cartao WHERE id = ?", [cartao]);
    assert.equal(c.criado_por_id, null); assert.equal(c.responsavel_id, null);
    assert.equal((await app.banco.um("SELECT responsavel_id FROM core_itemagenda WHERE titulo = 'Reunião da Ana'")).responsavel_id, null);
    assert.equal((await app.banco.um("SELECT lider_id FROM core_equipe WHERE id = ?", [ids.equipe])).lider_id, null, "deixa de liderar");
    assert.equal(await n("SELECT COUNT(*) AS n FROM core_equipemembro WHERE pessoa_id = ?", [pAna.id]), 0);
    assert.equal(await n("SELECT COUNT(*) AS n FROM core_equipemembro WHERE equipe_id = ?", [ids.equipe]), 2, "bia e admin continuam");
    // A sessao dela caiu junto.
    const ana = app.navegador();
    assert.equal((await ana.entrar("ana")).status, 200, "nao entra mais");
  });

  test("pessoa sem conta tambem se exclui; a Administracao continua funcionando", async () => {
    const id = await app.banco.inserir("core_responsavel", { nome: "Freela Sem Conta", area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000" });
    const tela = await admin.get(`/administracao/${id}/excluir/`);
    assert.match(tela.texto, /sem conta de acesso/);
    assert.equal((await admin.post(`/administracao/${id}/excluir/`)).status, 302);
    assert.ok(!(await pessoa("Freela Sem Conta")));
    assert.equal((await admin.get("/administracao/")).status, 200);
  });
});
