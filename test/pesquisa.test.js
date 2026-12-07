// Pesquisa anônima (10/11/2026): página pública, linha sem identificação,
// um envio por mês pelo cookie e painel só para quem administra, com mínimo de 3.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { cicloAtual, resultados, validar } from "../backend/dominio/pesquisa.js";
import { subir } from "./apoio-web.js";

// O plano de saúde saiu da pesquisa em 24/11/2026: mandar os campos antigos não grava nada deles.
const NOTAS = { satisfacao: "4", enps: "9", clima: "5", lideranca: "3", reconhecimento: "4" };
const PERCEPCOES = {
  sentimento_empresa: " Sinto orgulho da empresa. ",
  melhorias_recentes: " Percebi reuniões mais objetivas. ",
  ambiente_trabalho: " Discordo de <script>alert('identificacao')</script> e sugiro mais diálogo. ",
  lideranca_setor: " A liderança do setor acompanha as entregas. ",
  lideranca_corporativa: " A liderança corporativa pode explicar melhor as decisões. ",
  comentario: " Falta melhorar a comunicação entre setores. ",
  pontos_fortes: " A colaboração é muito boa e merece ser intensificada. ",
  obstaculos: " Falta de retorno rápido entre os setores atrapalha as entregas. ",
};
// Desde 16/11/2026 as oito perguntas abertas são obrigatórias: a resposta de base já as leva.
const RESPOSTA = { ...NOTAS, ...PERCEPCOES, comentario: "  Mais reuniões curtas.  " };
const COLUNAS_NOVAS = Object.keys(PERCEPCOES).filter((campo) => campo !== "comentario");
const CAMPOS_DE_TEXTO = Object.keys(PERCEPCOES);

async function colunas(banco) {
  if (banco.dialeto === "sqlite") return (await banco.consultar("PRAGMA table_info(core_respostapesquisa)")).map((c) => c.name).sort();
  return (await banco.consultar("SELECT column_name FROM information_schema.columns WHERE table_name = 'core_respostapesquisa'"))
    .map((c) => c.column_name).sort();
}

describe("pesquisa anônima", () => {
  let app;
  before(async () => {
    app = await subir();
    await app.criarConta("chefe", "Administracao");
    await app.criarConta("ana", "Marketing");
  });
  after(() => app.encerrar());

  test("a tela de entrar tem o link, sem script inline", async () => {
    for (const caminho of ["/contas/entrar/", "/contas/pedir-acesso/"]) {
      const r = await app.navegador().get(caminho);
      assert.match(r.texto, /class="login-pesquisa" href="\/pesquisa\/"/);
      assert.doesNotMatch(r.texto, /<script(?![^>]*\bsrc=)[^>]*>/);
      assert.doesNotMatch(r.texto, /\son[a-z]+="/);
    }
  });

  test("a tabela não tem nenhuma coluna que identifique ou date a resposta", async () => {
    assert.deepEqual(await colunas(app.banco),
      ["ciclo", "clima", "comentario", "enps", "id", "lideranca", "plano", "plano_obs", "reconhecimento", "satisfacao", ...COLUNAS_NOVAS].sort());
  });

  test("abre sem login, recusa sem CSRF e grava uma linha anônima", async () => {
    const nav = app.navegador();
    const tela = await nav.get("/pesquisa/");
    assert.equal(tela.status, 200);
    assert.match(tela.texto, /data-pesquisa-react/);

    const semCsrf = await nav.post("/pesquisa/", RESPOSTA, { comCsrf: false });
    assert.equal(semCsrf.status, 403);

    const antes = Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_respostapesquisa")).n);
    assert.doesNotMatch(tela.texto, /plano/i, "o plano de saúde saiu da pesquisa");
    const r = await nav.post("/pesquisa/", { ...RESPOSTA, plano: "Quero participar", plano_obs: "Incluir dependentes." });
    assert.equal(r.status, 200);
    assert.match(r.texto, /Missão cumprida/);
    assert.match(r.cabecalhos.get("set-cookie"), /pesquisa_respondida=\d{4}-\d{2};.*HttpOnly/);
    const linhas = await app.banco.consultar("SELECT * FROM core_respostapesquisa");
    assert.equal(linhas.length, antes + 1);
    const ultima = linhas.at(-1);
    assert.equal(ultima.ciclo, cicloAtual(app.config.fuso));
    assert.equal(ultima.comentario, "Mais reuniões curtas.");
    assert.equal(ultima.plano, "", "o campo antigo do plano é ignorado");
    assert.equal(ultima.plano_obs, null);
    assert.equal(Number(ultima.enps), 9);
    for (const campo of COLUNAS_NOVAS) assert.equal(ultima[campo], PERCEPCOES[campo].trim(), `${campo}: a resposta aberta é gravada sem os espaços das pontas`);

    const de_novo = await nav.get("/pesquisa/");
    assert.match(de_novo.texto, /Você já respondeu este mês/);
    const repetido = await nav.post("/pesquisa/", RESPOSTA);
    assert.match(repetido.texto, /Você já respondeu este mês/);
    assert.equal((await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length, antes + 1);
  });

  test("as oito perguntas abertas aparecem no formulário público e suas respostas são gravadas separadamente", async () => {
    const nav = app.navegador();
    const tela = await nav.get("/pesquisa/");
    for (const campo of CAMPOS_DE_TEXTO) assert.match(tela.texto, new RegExp(`name="${campo}"`), campo);
    const antes = Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_respostapesquisa")).n);
    const resposta = await nav.post("/pesquisa/", { ...RESPOSTA, ...PERCEPCOES, usuario_id: "999", pessoa: "Não gravar identificação" });
    assert.equal(resposta.status, 200);
    assert.match(resposta.texto, /Missão cumprida/);
    const linhas = await app.banco.consultar("SELECT * FROM core_respostapesquisa");
    assert.equal(linhas.length, antes + 1);
    const gravada = linhas.find((l) => l.comentario === PERCEPCOES.comentario.trim());
    assert.ok(gravada);
    for (const campo of CAMPOS_DE_TEXTO) assert.equal(gravada[campo], PERCEPCOES[campo].trim(), campo);
    assert.equal(Number(gravada.satisfacao), 4);
    assert.equal(Number(gravada.enps), 9);
    assert.ok(!Object.hasOwn(gravada, "usuario_id"));
    assert.ok(!Object.hasOwn(gravada, "pessoa"));
  });

  test("as perguntas abertas são obrigatórias, têm limite de 1500 e conservam o texto após erro", async () => {
    const vazias = validar({ ...RESPOSTA, ...Object.fromEntries(CAMPOS_DE_TEXTO.map((campo) => [campo, "  "])) });
    assert.deepEqual(Object.keys(vazias.erros).sort(), [...CAMPOS_DE_TEXTO].sort());
    for (const campo of CAMPOS_DE_TEXTO) assert.equal(vazias.erros[campo], "Responda a esta pergunta.", campo);
    assert.deepEqual(validar(RESPOSTA).erros, {});
    const visitante = app.navegador();
    const tela = await visitante.get("/pesquisa/");
    for (const campo of CAMPOS_DE_TEXTO) assert.match(tela.texto, new RegExp(`<textarea[^>]*name="${campo}"[^>]*required`), campo);
    assert.doesNotMatch(tela.texto, /name="plano/);
    const total = Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_respostapesquisa")).n);
    const semTexto = await visitante.post("/pesquisa/", { ...RESPOSTA, pontos_fortes: "   " });
    assert.equal(semTexto.status, 400);
    assert.match(semTexto.texto, /Responda a esta pergunta/);
    assert.equal(Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_respostapesquisa")).n), total, "resposta incompleta não é gravada");
    for (const campo of CAMPOS_DE_TEXTO) {
      assert.equal(validar({ ...RESPOSTA, [campo]: "a".repeat(1500) }).erros[campo], undefined, campo);
      const nav = app.navegador();
      await nav.get("/pesquisa/");
      const antes = Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_respostapesquisa")).n);
      const r = await nav.post("/pesquisa/", { ...RESPOSTA, ...PERCEPCOES, [campo]: "x".repeat(1501) });
      assert.equal(r.status, 400, campo);
      assert.match(r.texto, /no máximo 1500/, campo);
      const textarea = new RegExp(`<textarea\\b(?=[^>]*\\bname="${campo}")[^>]*>([\\s\\S]*?)<\\/textarea>`).exec(r.texto);
      assert.ok(textarea, `o campo ${campo} continua disponível no formulário`);
      assert.equal(textarea[1].trim(), "x".repeat(1501), campo);
      assert.match(r.texto, campo === "lideranca_corporativa" ? /Sinto orgulho da empresa/ : /A liderança corporativa pode explicar melhor as decisões/);
      assert.equal(Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_respostapesquisa")).n), antes, campo);
      if (campo !== "ambiente_trabalho") {
        assert.match(r.texto, /&lt;script&gt;/);
        assert.doesNotMatch(r.texto, /<script>alert\('identificacao'\)<\/script>/);
      }
    }
  });

  test("valores fora da faixa são recusados", async () => {
    const nav = app.navegador();
    await nav.get("/pesquisa/");
    const antes = (await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length;
    const r = await nav.post("/pesquisa/", { ...RESPOSTA, satisfacao: "6", enps: "11", comentario: "x".repeat(1501) });
    assert.equal(r.status, 400);
    assert.match(r.texto, /Escolha de 1 a 5 estrelas/);
    assert.match(r.texto, /Escolha uma nota de 0 a 10/);
    assert.match(r.texto, /no máximo 1500/);
    assert.equal((await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length, antes);
  });

  test("o painel exige Administração e só mostra números com 3 respostas", async () => {
    const ciclo = "2026-01";
    const anonimo = await app.navegador().get(`/pesquisa/resultados/?ciclo=${ciclo}`);
    assert.equal(anonimo.status, 302);
    const ana = app.navegador();
    await ana.entrar("ana");
    assert.equal((await ana.get("/pesquisa/resultados/")).status, 403);
    assert.equal((await ana.get(`/pesquisa/resultados/dados.csv?ciclo=${ciclo}`)).status, 403);

    const chefe = app.navegador();
    await chefe.entrar("chefe");
    const inserir = (c) => app.banco.inserir("core_respostapesquisa", {
      ciclo, satisfacao: 4, enps: 10, clima: 4, lideranca: 4, reconhecimento: 4, plano: "Quero participar", plano_obs: c ? `obs ${c}` : null, comentario: c,
    });
    await inserir("um comentário");
    await inserir(null);
    let r = await chefe.get(`/pesquisa/resultados/?ciclo=${ciclo}`);
    assert.equal(r.status, 200);
    assert.match(r.texto, /Poucas respostas para mostrar sem identificar ninguém/);
    assert.doesNotMatch(r.texto, /eNPS/);
    assert.doesNotMatch(r.texto, /um comentário/);
    assert.equal((await chefe.get(`/pesquisa/resultados/dados.csv?ciclo=${ciclo}`)).status, 404);

    await inserir("outro comentário");
    r = await chefe.get(`/pesquisa/resultados/?ciclo=${ciclo}`);
    assert.match(r.texto, /eNPS/);
    assert.match(r.texto, /\+100/);
    assert.match(r.texto, /um comentário/);
    assert.doesNotMatch(r.texto, /plano de saúde/i, "respostas antigas do plano não aparecem no painel");
    assert.doesNotMatch(r.texto, /obs um comentário/);
    assert.doesNotMatch(r.texto, /Quero participar/);
    const csv = await chefe.get(`/pesquisa/resultados/dados.csv?ciclo=${ciclo}`);
    assert.equal(csv.status, 200);
    assert.match(csv.texto, /satisfacao;enps/);
    assert.doesNotMatch(csv.texto, /comentário/);
  });

  test("resultados agrupam os relatos por pergunta sem associá-los às notas e o CSV continua sem textos", async () => {
    const ciclo = "2026-02";
    const inserir = (extras = {}) => app.banco.inserir("core_respostapesquisa", {
      ciclo, satisfacao: 4, enps: 9, clima: 3, lideranca: 4, reconhecimento: 5,
      plano: "Quero participar", plano_obs: null, comentario: null, ...extras,
    });
    const primeira = Object.fromEntries(CAMPOS_DE_TEXTO.map((campo) => [campo, `Primeiro relato sobre ${campo}.`]));
    const terceira = Object.fromEntries(CAMPOS_DE_TEXTO.map((campo) => [campo, `Segundo relato sobre ${campo}.`]));
    terceira.ambiente_trabalho = "Melhorar & acolher <script>ameaça()</script>";
    await inserir(primeira);
    await inserir(); // Resposta antiga, sem os novos campos, continua válida no mesmo ciclo.
    const chefe = app.navegador();
    await chefe.entrar("chefe");
    const oculto = await resultados(app.banco, ciclo);
    assert.equal(oculto.mostrar, false);
    assert.equal(oculto.percepcoes, undefined);
    const telaOculta = await chefe.get(`/pesquisa/resultados/?ciclo=${ciclo}`);
    for (const texto of Object.values(primeira)) assert.ok(!telaOculta.texto.includes(texto));

    await inserir(terceira);
    const r = await resultados(app.banco, ciclo);
    assert.equal(r.mostrar, true);
    assert.deepEqual(r.percepcoes.map((p) => p.campo).sort(), [...CAMPOS_DE_TEXTO].sort());
    for (const grupo of r.percepcoes) {
      assert.deepEqual(Object.keys(grupo).sort(), ["campo", "pergunta", "respostas"]);
      assert.equal(typeof grupo.pergunta, "string");
      assert.ok(grupo.pergunta.trim().length > 20, grupo.campo);
      assert.deepEqual([...grupo.respostas].sort(), [primeira[grupo.campo], terceira[grupo.campo]].sort(), grupo.campo);
      assert.ok(grupo.respostas.every((resposta) => typeof resposta === "string"));
    }
    const tela = await chefe.get(`/pesquisa/resultados/?ciclo=${ciclo}`);
    assert.equal(tela.status, 200);
    for (const grupo of r.percepcoes) {
      assert.ok(tela.texto.includes(grupo.pergunta), grupo.campo);
      assert.ok(tela.texto.includes(primeira[grupo.campo]), grupo.campo);
    }
    assert.match(tela.texto, /Melhorar &amp; acolher &lt;script&gt;ameaça\(\)&lt;\/script&gt;/);
    assert.doesNotMatch(tela.texto, /<script>ameaça\(\)<\/script>/);

    const csv = await chefe.get(`/pesquisa/resultados/dados.csv?ciclo=${ciclo}`);
    assert.equal(csv.status, 200);
    assert.equal(csv.texto.replace(/^\uFEFF/, "").split("\r\n")[0], "satisfacao;enps;clima;lideranca;reconhecimento");
    assert.doesNotMatch(csv.texto, /participar/);
    for (const texto of [...Object.values(primeira), ...Object.values(terceira)]) assert.ok(!csv.texto.includes(texto));
    for (const campo of COLUNAS_NOVAS) assert.ok(!csv.texto.includes(campo));
    const ana = app.navegador();
    await ana.entrar("ana");
    assert.equal((await ana.get(`/pesquisa/resultados/?ciclo=${ciclo}`)).status, 403);
    assert.equal((await ana.get(`/pesquisa/resultados/dados.csv?ciclo=${ciclo}`)).status, 403);
  });

  test("quem administra oculta e mostra a pesquisa; oculta, nada é gravado", async () => {
    const ana = app.navegador();
    await ana.entrar("ana");
    await ana.get("/administracao/");
    assert.equal((await ana.post("/administracao/pesquisa/", { aberta: "0" })).status, 403);

    const chefe = app.navegador();
    await chefe.entrar("chefe");
    const adm = await chefe.get("/administracao/?secao=configuracoes");
    assert.match(adm.texto, /Ocultar pesquisa/);
    assert.equal((await chefe.post("/administracao/pesquisa/", { aberta: "0" }, { comCsrf: false })).status, 403);
    assert.equal((await chefe.post("/administracao/pesquisa/", { aberta: "0" })).status, 302);
    assert.match((await chefe.get("/administracao/?secao=configuracoes")).texto, /Mostrar pesquisa/);

    const visitante = app.navegador();
    for (const caminho of ["/contas/entrar/", "/contas/pedir-acesso/"]) {
      assert.doesNotMatch((await visitante.get(caminho)).texto, /login-pesquisa/);
    }
    const fechada = await visitante.get("/pesquisa/");
    assert.match(fechada.texto, /A pesquisa está fechada/);
    const antes = (await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length;
    const r = await visitante.post("/pesquisa/", RESPOSTA);
    assert.match(r.texto, /A pesquisa está fechada/);
    assert.equal((await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length, antes);
    assert.equal((await chefe.get("/pesquisa/resultados/")).status, 200);

    await chefe.post("/administracao/pesquisa/", { aberta: "1", volta: "resultados" });
    assert.match((await app.navegador().get("/contas/entrar/")).texto, /login-pesquisa/);
  });

  test("o escritório inteiro responde do mesmo endereço: dez pessoas seguidas não são barradas", async () => {
    // Todos os navegadores dos testes saem do mesmo IP, como a equipe no mesmo Wi-Fi.
    const antes = (await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length;
    for (let i = 0; i < 10; i++) {
      const pessoa = app.navegador();
      await pessoa.get("/pesquisa/");
      const r = await pessoa.post("/pesquisa/", RESPOSTA);
      assert.equal(r.status, 200, `a pessoa ${i + 1} foi barrada`);
    }
    assert.equal((await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length, antes + 10);
  });
});
