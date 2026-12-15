// transferir-conta (22/10/2026): passa tudo de uma conta para outra (nivel, pessoa,
// quadros, conversas, mensagens, trabalhos, avisos, notificacoes) e apaga a primeira.
// E o jeito de trocar a conta de administracao sem perder o historico.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as chat from "../backend/dominio/chat.js";
import * as contas from "../backend/dominio/contas.js";
import * as quadros from "../backend/dominio/quadros.js";
import * as grupos from "../backend/dominio/grupos.js";
import { migrar } from "../backend/banco/migracoes.js";
import { BancoSqlite } from "../backend/banco/sqlite.js";
import { colunasDeContaNaTransferencia, transferirConta } from "../backend/dominio/pessoas.js";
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
let chamado;
const AGORA = "2026-12-15 10:00:00.000000";
const contar = async (tabela, coluna, id) => Number((await app.banco.um(`SELECT COUNT(*) AS n FROM ${tabela} WHERE ${coluna} = ?`, [id])).n);
const deck = (id, dono, slot) => app.banco.inserir("core_meet_deck_salvo", { id, owner_id: dono, slot, titulo: id, setor: null, conteudo: "{}", tamanho: 2, paginas: 1, criado: 1 }, { retorno: null });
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

  // As areas que vieram depois (revisao de 15/12/2026): reunioes, chamados, demandas
  // entre setores e o que e so do login.
  const b = app.banco;
  await b.inserir("core_meet_agenda", { id: "reuniao-da-velha", titulo: "Alinhamento", host_id: velha, inicio: 1, fim: 2, limite: 10 }, { retorno: null });
  await b.inserir("core_meet_convite", { reuniao_id: "reuniao-da-velha", usuario_id: thais.id }, { retorno: null });
  await deck("deck-velha-1", velha, 1);
  await deck("deck-velha-2", velha, 2);
  await deck("deck-nova-1", nova, 1); // o lugar 1 da nova ja esta ocupado
  await b.inserir("core_meet_deck_acesso", { item_id: "deck-velha-1", usuario_id: nova, slot: 1 }, { retorno: null });
  chamado = await b.inserir("core_ti_chamado", { tipo: "solicitacao", setor: "suporte", titulo: "Monitor", descricao: "x", solicitante_id: velha, responsavel_id: thais.id, criado_em: AGORA, atualizado_em: AGORA, prazo_resposta: AGORA });
  await b.inserir("core_ti_acesso", { usuario_id: velha, setor: "suporte" }, { retorno: null });
  await b.inserir("core_ti_acesso", { usuario_id: velha, setor: "seguranca" }, { retorno: null });
  await b.inserir("core_ti_acesso", { usuario_id: nova, setor: "suporte" }, { retorno: null }); // em comum
  await b.inserir("core_corp_perfil", { usuario_id: velha, setor: null, papel: "diretoria" }, { retorno: null });
  await b.inserir("core_corp_demanda", { origem: "marketing", destino: "ti", autor_id: velha, responsavel_id: velha, titulo: "Site", descricao: "x", categoria: "geral", criado_em: AGORA, atualizado_em: AGORA });
  await b.inserir("core_agendagrupo", { id: "grupo-da-velha", dono_id: velha, nome: "Diretoria" }, { retorno: null });
  await b.inserir("core_mfa_recovery", { usuario_id: velha, codigo_hash: "a".repeat(64) }, { retorno: null });
});
after(() => app.encerrar());

describe("transferir-conta", () => {
  test("recusa conta inexistente ou a mesma conta", async () => {
    await assert.rejects(transferirConta(app.banco, { de: "Guilherme", para: "ninguem" }), /Não existe conta chamada "ninguem"/);
    await assert.rejects(transferirConta(app.banco, { de: "Gui", para: "Gui" }), /mesma/);
  });

  // A lista de tabelas de transferirConta e escrita a mao. Coluna nova que aponta para a
  // conta e fica de fora some (CASCADE) ou perde o autor (SET NULL) na transferencia, sem
  // erro nenhum: este teste obriga quem cria a tabela a decidir o que acontece com ela.
  test("toda coluna do esquema que aponta para uma conta tem destino decidido na transferencia", async () => {
    const esquema = new BancoSqlite(":memory:");
    await migrar(esquema);
    const noEsquema = (await esquema.consultar(
      `SELECT m.name AS tabela, f."from" AS coluna FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f
        WHERE m.type = 'table' AND f."table" = 'auth_user' ORDER BY 1, 2`,
    )).map((l) => `${l.tabela}.${l.coluna}`);
    await esquema.fechar();
    assert.ok(noEsquema.length > 80, "o esquema foi lido");
    const tratadas = colunasDeContaNaTransferencia();
    assert.deepEqual(noEsquema.filter((c) => !tratadas.includes(c)), [], "coluna de conta sem destino em dominio/pessoas.js");
    assert.deepEqual(tratadas.filter((c) => !noEsquema.includes(c)), [], "coluna listada que nao existe mais no esquema");
    assert.equal(new Set(tratadas).size, tratadas.length, "coluna listada duas vezes");
  });

  test("materiais salvos que nao cabem na conta que recebe: a transferencia nem comeca", async () => {
    const cheia = await app.criarConta("cheia", "Marketing");
    const lotada = await app.criarConta("lotada", "Marketing");
    for (const [dono, nome] of [[cheia, "c"], [lotada, "l"]]) {
      for (const slot of [1, 2, 3]) {
        await app.banco.inserir("core_meet_original_salvo", { id: `doc-${nome}-${slot}`, owner_id: dono, slot, titulo: "Contrato", setor: null, tamanho: 10, versoes: 1, ext: "pdf", criado: 1 }, { retorno: null });
      }
    }
    await assert.rejects(transferirConta(app.banco, { de: "cheia", para: "lotada" }), /só tem lugar para 0 de 3 documentos salvos de "cheia" \(o limite é 3 por conta\)/);
    assert.ok(await contas.buscarPorUsername(app.banco, "cheia"), "a conta de origem continua la");
    assert.equal(await contar("core_meet_original_salvo", "owner_id", cheia), 3);
    assert.equal(await contar("core_meet_original_salvo", "owner_id", lotada), 3);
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

    // Reunioes: a agenda e os materiais salvos vem junto (antes eram apagados com a conta).
    assert.equal((await app.banco.um("SELECT host_id FROM core_meet_agenda WHERE id = 'reuniao-da-velha'")).host_id, nova);
    assert.equal(await contar("core_meet_convite", "reuniao_id", "reuniao-da-velha"), 1, "o convite da Thais continua");
    const decks = await app.banco.consultar("SELECT id, slot FROM core_meet_deck_salvo WHERE owner_id = ? ORDER BY slot", [nova]);
    assert.deepEqual(decks.map((d) => [d.id, Number(d.slot)]), [["deck-nova-1", 1], ["deck-velha-1", 2], ["deck-velha-2", 3]], "os da velha ocupam os lugares livres");
    assert.match(texto, /2 apresentações salvas: de "Guilherme" para "Gui"/);
    assert.equal(await contar("core_meet_deck_acesso", "usuario_id", nova), 0, "dona do material nao fica com acesso a ele");
    // Chamados e demandas entre setores: o historico nao fica sem autor.
    const c = await app.banco.um("SELECT solicitante_id, responsavel_id FROM core_ti_chamado WHERE id = ?", [chamado]);
    assert.equal(c.solicitante_id, nova);
    assert.notEqual(c.responsavel_id, nova, "o que e de outra conta nao muda");
    assert.deepEqual((await app.banco.consultar("SELECT setor FROM core_ti_acesso WHERE usuario_id = ? ORDER BY setor", [nova])).map((l) => l.setor), ["seguranca", "suporte"]);
    assert.match(texto, /1 filas de chamados em comum: ficou a linha de "Gui"/);
    assert.equal((await app.banco.um("SELECT papel FROM core_corp_perfil WHERE usuario_id = ?", [nova])).papel, "diretoria");
    const d = await app.banco.um("SELECT autor_id, responsavel_id FROM core_corp_demanda WHERE titulo = 'Site'");
    assert.deepEqual([d.autor_id, d.responsavel_id], [nova, nova]);
    assert.equal((await app.banco.um("SELECT dono_id FROM core_agendagrupo WHERE id = 'grupo-da-velha'")).dono_id, nova);
    // O que e do login da conta que sai nao passa, e o relato avisa.
    assert.equal(await contar("core_mfa_recovery", "usuario_id", nova), 0);
    assert.equal(Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_mfa_recovery")).n), 0);
    assert.match(texto, /código\(s\) de recuperação da verificação em duas etapas de "Guilherme": não passa de conta/);
    // Nenhuma coluna de conta ficou apontando para a conta apagada.
    for (const coluna of colunasDeContaNaTransferencia()) {
      const [tabela, campo] = coluna.split(".");
      assert.equal(await contar(tabela, campo, velha), 0, coluna);
    }
  });
});
