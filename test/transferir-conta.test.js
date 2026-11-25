// transferir-conta (22/10/2026): passa tudo de uma conta para outra (nivel, pessoa,
// quadros, conversas, mensagens, trabalhos, avisos, notificacoes) e apaga a primeira.
// E o jeito de trocar a conta de administracao sem perder o historico.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as chat from "../backend/dominio/chat.js";
import * as contas from "../backend/dominio/contas.js";
import * as quadros from "../backend/dominio/quadros.js";
import * as grupos from "../backend/dominio/grupos.js";
import { transferirConta } from "../backend/dominio/pessoas.js";
import * as repo from "../backend/dominio/repositorio.js";
import { preferenciasDaVisao, registrarUso, salvarPrioridade } from "../backend/dominio/visao-pessoal.js";
import { subir } from "./apoio-web.js";

let app;
let velha;
let nova;
let pessoaVelha;
let quadro;
let geral;
let direta;
let listaCompartilhada;
let grupoPrivado;
const hub = { publicar() {}, publicarVarios() {}, sinalizar() {}, estaOnline() { return false; } };

before(async () => {
  app = await subir({ equipeAutomatica: false });
  velha = await app.criarConta("Guilherme", null, { superusuario: true, pessoa: "Guilherme" });
  nova = await app.criarConta("Gui", "Marketing");
  await app.criarConta("thais", "Marketing", { pessoa: "Thais" });
  pessoaVelha = (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [velha])).id;
  const uVelha = await contas.carregarUsuario(app.banco, velha);
  const uNova = await contas.carregarUsuario(app.banco, nova);
  const thais = await contas.carregarUsuario(app.banco, (await contas.buscarPorUsername(app.banco, "thais")).id);

  const g = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub });
  quadro = await g.criarQuadro(uVelha, "Campanha");
  await g.definirMembro(quadro, nova, true); // as duas no mesmo quadro: a linha da nova fica
  const outro = await g.criarQuadro(uNova, "Da Gui");
  await g.definirMembro(outro, velha, false);
  const terceiro = await g.criarQuadro(thais, "Lista da Thais");
  listaCompartilhada = (await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao LIMIT 1", [terceiro])).id;
  await app.banco.inserir("core_listamembro", { lista_id: listaCompartilhada, usuario_id: velha, pode_editar: 1 });
  await app.banco.inserir("core_quadroordem", { quadro_id: quadro, usuario_id: velha, posicao: 0 });

  const c = chat.criarGravacoesDoChat({ banco: app.banco, hub });
  grupoPrivado = (await grupos.criarGrupo(app.banco, uVelha, { nome: "Grupo que acompanha a conta", pessoas: [thais.responsavel.id] })).id;
  geral = (await app.banco.um("SELECT id FROM core_conversa WHERE tipo = 'geral'")).id;
  await c.marcarLida(uVelha, geral);
  await c.marcarLida(uNova, geral);
  await c.enviar(uVelha, await chat.acessoAConversa(app.banco, uVelha, geral), "oi da conta velha");
  direta = await c.abrirDireta(uVelha, thais.id);
  await c.enviar(uVelha, await chat.acessoAConversa(app.banco, uVelha, direta), "a dois");
  await repo.inserir(app.banco, "aviso", { titulo: "Aviso", texto: "x", criado_por: velha });
  await registrarUso(app.banco, velha, "demandas");
  await registrarUso(app.banco, velha, "agenda");
  await registrarUso(app.banco, nova, "agenda");
  await salvarPrioridade(app.banco, velha, "demandas");
});
after(() => app.encerrar());

describe("transferir-conta", () => {
  test("recusa conta inexistente ou a mesma conta", async () => {
    await assert.rejects(transferirConta(app.banco, { de: "Guilherme", para: "ninguem" }), /Não existe conta chamada "ninguem"/);
    await assert.rejects(transferirConta(app.banco, { de: "Gui", para: "Gui" }), /mesma/);
  });

  test("a nova vira superusuario, herda a pessoa, os quadros, as conversas e as mensagens; a velha some", async () => {
    const { relato } = await transferirConta(app.banco, { de: "Guilherme", para: "Gui" });
    const texto = relato.join("\n");
    assert.match(texto, /"Gui" virou superusuário/);
    assert.match(texto, /pessoa "Guilherme" passou a ser de "Gui"/);
    assert.match(texto, /2 quadro\(s\) que uma compartilhava com a outra/);
    assert.match(texto, /1 conversas em comum: ficou a linha de "Gui"/);
    assert.match(texto, /conta "Guilherme" \(id \d+\) apagada/);

    assert.equal(await contas.buscarPorUsername(app.banco, "Guilherme"), undefined);
    const u = await app.banco.um("SELECT is_superuser, is_active FROM auth_user WHERE id = ?", [nova]);
    assert.equal(Boolean(u.is_superuser), true);
    assert.equal(Boolean(u.is_active), true);
    assert.equal((await app.banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [pessoaVelha])).usuario_id, nova);
    assert.equal((await app.banco.um("SELECT dono_id FROM core_quadro WHERE id = ?", [quadro])).dono_id, nova);
    assert.equal((await app.banco.consultar("SELECT * FROM core_quadromembro WHERE usuario_id = ?", [nova])).length, 0, "dona dos dois quadros, membro de nenhum");
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_quadro WHERE dono_id = ?", [nova])).n, 2);
    assert.equal((await app.banco.um("SELECT pode_editar FROM core_listamembro WHERE lista_id = ? AND usuario_id = ?", [listaCompartilhada, nova])).pode_editar, 1);
    assert.equal((await app.banco.um("SELECT posicao FROM core_quadroordem WHERE quadro_id = ? AND usuario_id = ?", [quadro, nova])).posicao, 0);
    const naGeral = await app.banco.consultar("SELECT usuario_id FROM core_conversamembro WHERE conversa_id = ?", [geral]);
    assert.deepEqual(naGeral.map((l) => l.usuario_id), [nova], "na geral, uma linha so, a da Gui");
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_mensagem WHERE usuario_id = ?", [nova])).n, 2);
    assert.equal((await app.banco.um("SELECT criado_por_id FROM core_aviso WHERE titulo = 'Aviso'")).criado_por_id, nova);
    const uNova = await contas.carregarUsuario(app.banco, nova);
    assert.ok(await chat.acessoAConversa(app.banco, uNova, direta), "a Gui entra na conversa a dois que era da velha");
    assert.ok(await chat.acessoAConversa(app.banco, uNova, grupoPrivado), "a identidade do convite privado acompanha a transferência autorizada no CLI");
    assert.equal((await app.banco.um("SELECT usuario_id FROM core_conversapessoa WHERE conversa_id = ? AND pessoa_id = ?", [grupoPrivado, pessoaVelha])).usuario_id, nova);
    assert.ok(uNova.grupos.includes("Marketing"), "o grupo que ja tinha ficou");
    const pessoal = await preferenciasDaVisao(app.banco, nova);
    assert.equal(pessoal.prioridade, "demandas");
    assert.deepEqual(pessoal.uso.map((u) => u.secao).sort(), ["agenda", "demandas"]);
  });
});
