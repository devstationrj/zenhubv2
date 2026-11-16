// Os quadros das Demandas (05/10/2026): cada conta com os seus quadros, listas e
// cartoes (demanda ou anotacao), compartilhaveis escolhendo quem edita e quem so
// ve. O que mais importa aqui e que ninguem entra no quadro dos outros.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { hojeNoFuso } from "../backend/dominio/tempo.js";
import { subir } from "./apoio-web.js";

let app;
let ana; // Marketing, dona do quadro principal
let beto; // Administracao, chamado para editar
let lia; // Diretoria, chamada so para ver
let caio; // Marketing, fora do quadro
let raiz; // superusuario, fora do quadro
const conta = {};
let hoje;

const fetch = { cabecalhos: { "X-Requested-With": "fetch" } };
const um = (sql, p = []) => app.banco.um(sql, p);
const todos = (sql, p = []) => app.banco.consultar(sql, p);
const listasDe = async (quadro) => todos("SELECT id, nome, posicao FROM core_lista WHERE quadro_id = ? ORDER BY posicao, id", [quadro]);
const ordemDa = async (lista) => (await todos("SELECT titulo FROM core_cartao WHERE lista_id = ? ORDER BY posicao, id", [lista])).map((c) => c.titulo);

/** Cria o quadro pela tela, como a pessoa faz. Devolve o id. */
async function novoQuadro(quem, nome) {
  await quem.get("/demandas/novo/");
  const r = await quem.post("/demandas/novo/", { nome });
  assert.equal(r.status, 302);
  return Number(/\/demandas\/(\d+)\/$/.exec(r.local)[1]);
}

/** Cria um cartao pela tela. Devolve o id. */
async function novoCartao(quem, lista, campos, tipo = "demanda") {
  await quem.get(`/demandas/cartoes/novo/?lista=${lista}&tipo=${tipo}`);
  const r = await quem.post(`/demandas/cartoes/novo/?tipo=${tipo}`, { lista: String(lista), prioridade: "media", ...campos });
  assert.equal(r.status, 302, JSON.stringify(campos));
  return (await um("SELECT id FROM core_cartao WHERE titulo = ? ORDER BY id DESC", [campos.titulo])).id;
}

let quadro;
let aFazer;
let fazendo;
let feito;

before(async () => {
  app = await subir();
  hoje = hojeNoFuso(app.config.fuso);
  conta.ana = await app.criarConta("ana", "Marketing", { pessoa: "Ana Souza" });
  conta.beto = await app.criarConta("beto", "Administracao");
  conta.lia = await app.criarConta("lia", "Diretoria");
  conta.caio = await app.criarConta("caio", "Marketing");
  conta.raiz = await app.criarConta("raiz", null, { superusuario: true });
  const entrar = async (nome) => {
    const n = app.navegador();
    await n.entrar(nome);
    return n;
  };
  ana = await entrar("ana");
  beto = await entrar("beto");
  lia = await entrar("lia");
  caio = await entrar("caio");
  raiz = await entrar("raiz");
  quadro = await novoQuadro(ana, "Campanha <b>de</b> dezembro");
  [aFazer, fazendo, feito] = (await listasDe(quadro)).map((l) => l.id);
});
after(() => app.encerrar());

describe("o quadro", () => {
  test("nasce com A fazer, Fazendo e Feito, e e da conta que criou", async () => {
    assert.deepEqual((await listasDe(quadro)).map((l) => l.nome), ["A fazer", "Fazendo", "Feito"]);
    assert.equal((await um("SELECT dono_id FROM core_quadro WHERE id = ?", [quadro])).dono_id, conta.ana);
    const t = (await ana.get(`/demandas/${quadro}/`)).texto;
    assert.match(t, /Campanha &lt;b&gt;de&lt;\/b&gt; dezembro/, "o nome vem escapado");
    assert.match(t, /data-quadro="lista" data-ordem/);
    assert.match(t, new RegExp(`data-soltar-em="${aFazer}"`));
  });

  test("a Diretoria, que so le o resto do painel, cria e mexe nos proprios quadros", async () => {
    const dela = await novoQuadro(lia, "Pauta da diretoria");
    const [lista] = (await listasDe(dela)).map((l) => l.id);
    const id = await novoCartao(lia, lista, { titulo: "Revisar numeros" });
    assert.ok(id);
    assert.equal((await lia.post(`/demandas/cartoes/${id}/concluir/`, {}, fetch)).status, 204);
    assert.equal((await um("SELECT concluida FROM core_cartao WHERE id = ?", [id])).concluida, 1);
  });

  test("nome vazio e recusado ao lado do campo", async () => {
    await ana.get("/demandas/novo/");
    const r = await ana.post("/demandas/novo/", { nome: "   " });
    assert.equal(r.status, 200);
    assert.match(r.texto, /Este campo é obrigatório/);
  });

  test("a lista de quadros separa os meus dos compartilhados comigo", async () => {
    const t = (await ana.get("/demandas/")).texto;
    assert.match(t, /Meus quadros/);
    assert.match(t, /só seu/);
    assert.ok(!t.includes("Pauta da diretoria"), "o quadro da Lia nao aparece para a Ana");
  });
});

describe("ninguem entra no quadro dos outros", () => {
  let cartao;
  before(async () => {
    cartao = await novoCartao(ana, aFazer, { titulo: "Segredo da Ana", texto: "so dela" });
  });

  test("quem nao esta no quadro recebe 404 em tudo — nem a existencia vaza", async () => {
    for (const quem of [caio, raiz]) {
      for (const caminho of [`/demandas/${quadro}/`, `/demandas/${quadro}/editar/`, `/demandas/${quadro}/compartilhar/`,
        `/demandas/cartoes/${cartao}/`, `/demandas/cartoes/${cartao}/editar/`, `/demandas/listas/${aFazer}/editar/`,
        `/demandas/${quadro}/?parcial=principal`]) {
        assert.equal((await quem.get(caminho)).status, 404, caminho);
      }
      assert.equal((await quem.post(`/demandas/cartoes/${cartao}/mover/`, { lista: String(feito), de: String(aFazer) }, fetch)).status, 404);
      assert.equal((await quem.post(`/demandas/cartoes/${cartao}/concluir/`)).status, 404);
      assert.equal((await quem.post(`/demandas/${quadro}/excluir/`)).status, 404);
      assert.equal((await quem.post(`/demandas/${quadro}/listas/nova/`, { nome: "Invasao" })).status, 404);
    }
    assert.equal((await um("SELECT lista_id FROM core_cartao WHERE id = ?", [cartao])).lista_id, aFazer);
    assert.ok(await um("SELECT id FROM core_quadro WHERE id = ?", [quadro]));
  });

  test("nem a Visao geral nem a lista de quadros mostram o quadro alheio", async () => {
    assert.ok(!(await caio.get("/")).texto.includes("Segredo da Ana"));
    assert.ok(!(await caio.get("/demandas/")).texto.includes("Campanha"));
    assert.match((await ana.get("/")).texto, /Segredo da Ana/);
  });

  test("cartao novo so entra em lista onde a pessoa escreve", async () => {
    await caio.get("/demandas/novo/");
    await caio.post("/demandas/novo/", { nome: "Do Caio" });
    const t = (await caio.get("/demandas/cartoes/novo/")).texto;
    assert.ok(!t.includes(`value="${aFazer}"`), "a lista da Ana nem e oferecida");
    await caio.post("/demandas/cartoes/novo/", { titulo: "Infiltrado", lista: String(aFazer), prioridade: "media" });
    assert.ok(!(await um("SELECT id FROM core_cartao WHERE titulo = 'Infiltrado'")));
  });
});

describe("compartilhar: quem edita e quem so ve", () => {
  test("so o dono chega na tela de compartilhar e chama gente", async () => {
    const t = (await ana.get(`/demandas/${quadro}/compartilhar/`)).texto;
    assert.match(t, /Chamar alguém/);
    for (const nome of ["beto", "lia", "caio", "raiz"]) assert.match(t, new RegExp(`>${nome}<`), nome);
    assert.equal((await ana.post(`/demandas/${quadro}/compartilhar/`, { conta: String(conta.beto), papel: "editor" })).status, 302);
    assert.equal((await ana.post(`/demandas/${quadro}/compartilhar/`, { conta: String(conta.lia), papel: "leitor" })).status, 302);
    const membros = await todos("SELECT usuario_id, pode_editar FROM core_quadromembro WHERE quadro_id = ? ORDER BY usuario_id", [quadro]);
    assert.deepEqual(membros, [{ usuario_id: conta.beto, pode_editar: 1 }, { usuario_id: conta.lia, pode_editar: 0 }]);
  });

  test("a propria dona e uma conta inventada nao podem ser chamadas", async () => {
    for (const c of [conta.ana, 999999]) {
      const r = await ana.post(`/demandas/${quadro}/compartilhar/`, { conta: String(c), papel: "editor" });
      assert.equal(r.status, 200);
      assert.match(r.texto, /Faça uma escolha válida/);
    }
  });

  test("quem edita mexe nas listas e nos cartoes, mas nao compartilha, renomeia nem apaga o quadro", async () => {
    assert.match((await beto.get("/demandas/")).texto, /Compartilhados comigo[\s\S]*Campanha/);
    // O mesmo quadro aparece como compartilhado para Beto e como pessoal para Ana.
    assert.match((await beto.get("/demandas/")).texto, new RegExp(`class="quadro-bloco[^"]*compartilhado[^"]*" href="/demandas/${quadro}/"`));
    assert.match((await ana.get("/demandas/")).texto, new RegExp(`class="quadro-bloco[^"]*" href="/demandas/${quadro}/"`));
    const id = await novoCartao(beto, aFazer, { titulo: "Do Beto" });
    assert.equal((await um("SELECT criado_por_id FROM core_cartao WHERE id = ?", [id])).criado_por_id, conta.beto);
    assert.equal((await beto.post(`/demandas/cartoes/${id}/mover/`, { lista: String(fazendo), de: String(aFazer) }, fetch)).status, 204);
    for (const caminho of [`/demandas/${quadro}/compartilhar/`, `/demandas/${quadro}/editar/`, `/demandas/${quadro}/excluir/`]) {
      assert.equal((await beto.get(caminho)).status, 403, caminho);
    }
    assert.equal((await beto.post(`/demandas/${quadro}/excluir/`)).status, 403);
    assert.ok(await um("SELECT id FROM core_quadro WHERE id = ?", [quadro]));
  });

  test("quem so ve abre tudo, sem botao de mexer — e as rotas barram", async () => {
    const t = (await lia.get(`/demandas/${quadro}/`)).texto;
    assert.match(t, /Do Beto/);
    assert.match(t, /compartilhado com você só para ver/);
    assert.doesNotMatch(t, /data-soltar-em|data-arrastar|\+ Demanda|\+ Lista|cartao-feito/);
    const id = (await um("SELECT id FROM core_cartao WHERE titulo = 'Do Beto'")).id;
    assert.equal((await lia.get(`/demandas/cartoes/${id}/`)).status, 200);
    assert.equal((await lia.get(`/demandas/cartoes/${id}/editar/`)).status, 403);
    assert.equal((await lia.post(`/demandas/cartoes/${id}/mover/`, { lista: String(feito), de: String(fazendo) }, fetch)).status, 403);
    assert.equal((await lia.post(`/demandas/cartoes/${id}/concluir/`)).status, 403);
    assert.equal((await lia.post(`/demandas/${quadro}/listas/nova/`, { nome: "Da Lia" })).status, 403);
    assert.equal((await lia.post(`/demandas/listas/${aFazer}/excluir/`)).status, 403);
    assert.ok(!(await lia.get("/demandas/cartoes/novo/")).texto.includes(`value="${aFazer}"`), "lista de quem so ve nao e oferecida");
    assert.equal((await um("SELECT lista_id FROM core_cartao WHERE id = ?", [id])).lista_id, fazendo);
  });

  test("trocar o papel, tirar alguem e sair do quadro", async () => {
    await ana.post(`/demandas/${quadro}/compartilhar/`, { conta: String(conta.lia), papel: "editor" });
    assert.equal((await um("SELECT pode_editar FROM core_quadromembro WHERE quadro_id = ? AND usuario_id = ?", [quadro, conta.lia])).pode_editar, 1);
    await ana.post(`/demandas/${quadro}/compartilhar/`, { conta: String(conta.lia), papel: "leitor" });

    assert.equal((await ana.post(`/demandas/${quadro}/compartilhar/${conta.lia}/remover/`)).status, 302);
    assert.equal((await lia.get(`/demandas/${quadro}/`)).status, 404, "tirada, nao ve mais");

    await ana.post(`/demandas/${quadro}/compartilhar/`, { conta: String(conta.lia), papel: "leitor" });
    assert.equal((await lia.post(`/demandas/${quadro}/sair/`)).status, 302);
    assert.equal((await lia.get(`/demandas/${quadro}/`)).status, 404, "saiu, nao ve mais");
    // A dona "saindo" nao perde o quadro.
    await ana.post(`/demandas/${quadro}/sair/`);
    assert.equal((await ana.get(`/demandas/${quadro}/`)).status, 200);
  });
});

describe("os cartoes", () => {
  test("demanda e anotacao: cada uma com o seu formulario e o seu cartao", async () => {
    const formDemanda = (await ana.get(`/demandas/cartoes/novo/?lista=${aFazer}`)).texto;
    assert.match(formDemanda, /name="prazo"/);
    assert.match(formDemanda, /name="cor" value="amarelo"\s+checked/, "a demanda oferece cor e inicia com o padrao amarelo");
    assert.doesNotMatch(formDemanda, /name="canal"/, "os canais sairam das demandas");
    assert.match(formDemanda, new RegExp(`<input type="hidden" name="lista" value="${aFazer}">`), "a lista do + ja vem escolhida, e fixa: sem seletor");
    assert.doesNotMatch(formDemanda, /<select name="lista"/);
    const formAnotacao = (await ana.get(`/demandas/cartoes/novo/?lista=${aFazer}&tipo=anotacao`)).texto;
    assert.match(formAnotacao, /name="cor"/);
    assert.match(formAnotacao, /name="cor" value="amarelo"\s+checked/, "a anotacao conserva a cor padrao");
    assert.doesNotMatch(formAnotacao, /name="prazo"|name="prioridade"/);

    const nota = await novoCartao(ana, aFazer, { titulo: "Ideias soltas", cor: "rosa", texto: "Linha 1\nLinha <i>2</i>" }, "anotacao");
    const linha = await um("SELECT tipo, cor, concluida FROM core_cartao WHERE id = ?", [nota]);
    assert.deepEqual(linha, { tipo: "anotacao", cor: "rosa", concluida: 0 });
    const t = (await ana.get(`/demandas/${quadro}/`)).texto.replace(/\s+/g, " ");
    assert.match(t, /cartao-anotacao cor-rosa/);
    assert.match(t, /class="anotacao-texto">Linha 1 Linha &lt;i&gt;2&lt;\/i&gt;</);
    assert.equal((await ana.post(`/demandas/cartoes/${nota}/concluir/`)).status, 302, "anotacao nao tem 'concluida'");
    assert.equal((await um("SELECT concluida FROM core_cartao WHERE id = ?", [nota])).concluida, 0);
  });

  test("o cartao novo entra no TOPO da lista (26/10/2026); os outros descem", async () => {
    await novoCartao(ana, feito, { titulo: "Primeiro" });
    await novoCartao(ana, feito, { titulo: "Segundo" });
    assert.deepEqual(await ordemDa(feito), ["Segundo", "Primeiro"]);
  });

  test("concluir leva a demanda para o topo de Feito; reabrir a deixa la", async () => {
    const id = await novoCartao(ana, aFazer, { titulo: "Vai para Feito" });
    const pagina = (await ana.get(`/demandas/cartoes/${id}/`)).texto;
    assert.match(pagina, /✓ Concluir → Feito/, "o botao no topo do cartao");
    assert.equal((await ana.post(`/demandas/cartoes/${id}/concluir/`, {}, fetch)).status, 204);
    const depois = await um("SELECT lista_id, concluida FROM core_cartao WHERE id = ?", [id]);
    assert.equal(depois.lista_id, feito, "foi para a lista Feito");
    assert.equal(depois.concluida, 1);
    assert.equal((await ordemDa(feito))[0], "Vai para Feito", "no topo da lista");
    assert.match((await ana.get(`/demandas/cartoes/${id}/`)).texto, /↩ Reabrir/);
    assert.equal((await ana.post(`/demandas/cartoes/${id}/concluir/`, {}, fetch)).status, 204);
    assert.equal((await um("SELECT lista_id FROM core_cartao WHERE id = ?", [id])).lista_id, feito, "reabrir nao move");
  });

  test("concluir marca e desmarca, e a demanda concluida sai das abertas da Visao geral", async () => {
    const id = await novoCartao(ana, aFazer, { titulo: "Para concluir", prazo: hoje });
    const abertas = async () => Number(/Demandas abertas<\/div><div class="v">(\d+)</.exec((await ana.get("/")).texto.replace(/\s+/g, " "))[1]);
    const antes = await abertas();
    assert.equal((await ana.post(`/demandas/cartoes/${id}/concluir/`, {}, fetch)).status, 204);
    assert.equal(await abertas(), antes - 1);
    assert.match((await ana.get(`/demandas/${quadro}/`)).texto, /etiqueta-feita/);
    await ana.post(`/demandas/cartoes/${id}/concluir/`, {}, fetch);
    assert.equal(await abertas(), antes);
  });

  test("editar pelo formulario pode trocar de lista (o caminho sem arrastar) — so dentro do mesmo quadro", async () => {
    const id = await novoCartao(ana, aFazer, { titulo: "Vai pelo formulario" });
    const tela = (await ana.get(`/demandas/cartoes/${id}/editar/`)).texto;
    const versao = /name="versao" value="([^"]+)"/.exec(tela)[1];
    const r = await ana.post(`/demandas/cartoes/${id}/editar/`, { titulo: "Vai pelo formulario", lista: String(feito), prioridade: "alta", versao });
    assert.equal(r.status, 302);
    assert.equal((await um("SELECT lista_id FROM core_cartao WHERE id = ?", [id])).lista_id, feito);
    assert.equal((await ordemDa(feito)).at(-1), "Vai pelo formulario", "vai para o fim da lista nova");

    const outro = await novoQuadro(ana, "Outro quadro da Ana");
    const [listaDeOutro] = (await listasDe(outro)).map((l) => l.id);
    const recusado = await ana.post(`/demandas/cartoes/${id}/editar/`, { titulo: "Vai pelo formulario", lista: String(listaDeOutro), prioridade: "alta" });
    assert.equal(recusado.status, 200);
    assert.equal((await um("SELECT lista_id FROM core_cartao WHERE id = ?", [id])).lista_id, feito);
  });
});

describe("arrastar", () => {
  let a;
  let b;
  let c;
  before(async () => {
    // Criados de tras para a frente: o cartao novo entra no topo, entao a ordem fica A, B, C.
    c = await novoCartao(ana, fazendo, { titulo: "C" });
    b = await novoCartao(ana, fazendo, { titulo: "B" });
    a = await novoCartao(ana, fazendo, { titulo: "A" });
  });
  const mover = (id, corpo) => ana.post(`/demandas/cartoes/${id}/mover/`, corpo, fetch);

  test("muda a ordem dentro da lista: 'antes' e o cartao logo abaixo; sem ele, vai para o fim", async () => {
    const inicio = (await ordemDa(fazendo)).filter((t) => ["A", "B", "C"].includes(t));
    assert.deepEqual(inicio, ["A", "B", "C"]);
    assert.equal((await mover(c, { lista: String(fazendo), de: String(fazendo), antes: String(a) })).status, 204);
    assert.deepEqual((await ordemDa(fazendo)).filter((t) => ["A", "B", "C"].includes(t)), ["C", "A", "B"]);
    assert.equal((await mover(c, { lista: String(fazendo), de: String(fazendo), antes: "" })).status, 204);
    assert.deepEqual((await ordemDa(fazendo)).filter((t) => ["A", "B", "C"].includes(t)), ["A", "B", "C"]);
  });

  test("leva para outra lista, na posicao certa; se outra pessoa ja levou, 409 e nada anda", async () => {
    const primeiroDeFeito = (await um("SELECT id FROM core_cartao WHERE lista_id = ? ORDER BY posicao, id", [feito])).id;
    assert.equal((await mover(b, { lista: String(feito), de: String(fazendo), antes: String(primeiroDeFeito) })).status, 204);
    assert.equal((await ordemDa(feito))[0], "B");
    const velho = await mover(b, { lista: String(aFazer), de: String(fazendo) });
    assert.equal(velho.status, 409, "a tela via o cartao em Fazendo, mas ele ja estava em Feito");
    assert.equal((await um("SELECT lista_id FROM core_cartao WHERE id = ?", [b])).lista_id, feito);
  });

  test("lista de outro quadro (mesmo que seja da propria pessoa) nao recebe o cartao", async () => {
    const outro = await novoQuadro(ana, "Terceiro quadro");
    const [lista] = (await listasDe(outro)).map((l) => l.id);
    assert.equal((await mover(a, { lista: String(lista), de: String(fazendo) })).status, 404);
    assert.equal((await um("SELECT lista_id FROM core_cartao WHERE id = ?", [a])).lista_id, fazendo);
  });

  test("o quadro marca o cartao com a lista em que ele esta", async () => {
    const t = (await ana.get(`/demandas/${quadro}/`)).texto;
    assert.match(t, new RegExp(`data-cartao="${a}"\\s+data-arrastar data-mover="/demandas/cartoes/${a}/mover/" data-de="${fazendo}"`));
  });
});

describe("as listas", () => {
  test("criar (nome vazio e recusado), renomear e trocar de lugar", async () => {
    assert.equal((await ana.post(`/demandas/${quadro}/listas/nova/`, { nome: "Ideias" })).status, 302);
    const vazia = await ana.post(`/demandas/${quadro}/listas/nova/`, { nome: "" });
    assert.equal(vazia.status, 200);
    assert.match(vazia.texto, /Este campo é obrigatório/);
    const ideias = (await listasDe(quadro)).at(-1);
    assert.equal(ideias.nome, "Ideias", "entra no fim");

    await ana.get(`/demandas/listas/${ideias.id}/editar/`);
    await ana.post(`/demandas/listas/${ideias.id}/editar/`, { nome: "Ideias boas" });
    assert.equal((await um("SELECT nome FROM core_lista WHERE id = ?", [ideias.id])).nome, "Ideias boas");

    await ana.post(`/demandas/listas/${ideias.id}/mover/`, { direcao: "esquerda" });
    assert.deepEqual((await listasDe(quadro)).map((l) => l.nome), ["A fazer", "Fazendo", "Ideias boas", "Feito"]);
    await ana.post(`/demandas/listas/${aFazer}/mover/`, { direcao: "esquerda" });
    assert.equal((await listasDe(quadro))[0].nome, "A fazer", "a primeira nao passa da ponta");
  });

  test("excluir a lista leva os cartoes dela junto", async () => {
    const ideias = (await listasDe(quadro)).find((l) => l.nome === "Ideias boas");
    await novoCartao(ana, ideias.id, { titulo: "Some com a lista" });
    assert.match((await ana.get(`/demandas/listas/${ideias.id}/excluir/`)).texto, /1 cartão vai junto/);
    assert.equal((await ana.post(`/demandas/listas/${ideias.id}/excluir/`)).status, 302);
    assert.ok(!(await um("SELECT id FROM core_lista WHERE id = ?", [ideias.id])));
    assert.ok(!(await um("SELECT id FROM core_cartao WHERE titulo = 'Some com a lista'")));
  });
});

describe("apagar o quadro e o comeco", () => {
  test("so a dona apaga, digitando o nome do quadro — e vai tudo junto: listas, cartoes e quem estava nele", async () => {
    const q = await novoQuadro(ana, "Para apagar");
    const [lista] = (await listasDe(q)).map((l) => l.id);
    await novoCartao(ana, lista, { titulo: "Some com o quadro" });
    await ana.post(`/demandas/${q}/compartilhar/`, { conta: String(conta.beto), papel: "editor" });
    const tela = (await ana.get(`/demandas/${q}/excluir/`)).texto.replace(/\s+/g, " ");
    assert.match(tela, /3 listas · 1 cartão · compartilhado com 1 pessoa/);
    assert.match(tela, /data-confirmar-nome="Para apagar"/);
    const botao = new RegExp(`<a class="btn tiny ghost quadro-excluir acao acao-excluir" href="/demandas/${q}/excluir/"[^>]*data-acao="excluir"[^>]*data-confirmar-digitar="Para apagar"[^>]*>Excluir quadro</a>`);
    assert.match((await ana.get(`/demandas/${q}/`)).texto.replace(/\s+/g, " "), botao, "o React pede o nome antes de excluir");

    // Sem o nome, ou com outro nome, nada e apagado.
    for (const confirmacao of [undefined, "", "para apagar", "Outro"]) {
      const r = await ana.post(`/demandas/${q}/excluir/`, confirmacao === undefined ? {} : { confirmacao });
      assert.equal(r.status, 200, String(confirmacao));
      assert.match(r.texto, /O nome não confere\. Nada foi apagado\./);
    }
    assert.ok(await um("SELECT id FROM core_quadro WHERE id = ?", [q]));

    assert.equal((await ana.post(`/demandas/${q}/excluir/`, { confirmacao: "  Para apagar " })).status, 302);
    for (const [tabela, coluna] of [["core_quadro", "id"], ["core_lista", "quadro_id"], ["core_quadromembro", "quadro_id"]]) {
      assert.equal((await todos(`SELECT 1 AS x FROM ${tabela} WHERE ${coluna} = ?`, [q])).length, 0, tabela);
    }
    assert.ok(!(await um("SELECT id FROM core_cartao WHERE titulo = 'Some com o quadro'")));
  });

  test("sem quadro nenhum, 'Nova demanda' leva a criar o primeiro", async () => {
    const r = await raiz.get("/demandas/cartoes/novo/");
    assert.equal(r.status, 302);
    assert.equal(r.local, "/demandas/novo/");
  });
});
