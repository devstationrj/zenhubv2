import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { deflateRawSync } from "node:zlib";

import { liberarAba } from "../backend/dominio/configuracao.js";
import { lerPlanilha } from "../backend/dominio/planilhas.js";
import { abrirEventos, subir } from "./apoio-web.js";

/** Um .xlsx de verdade (ZIP com os XML do Excel), montado à mão para o teste. */
function xlsx(arquivos) {
  const locais = [], centrais = [];
  let posicao = 0;
  for (const [nome, texto] of Object.entries(arquivos)) {
    const nomeBytes = Buffer.from(nome), dados = deflateRawSync(Buffer.from(texto));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(dados.length, 18); local.writeUInt32LE(Buffer.byteLength(texto), 22); local.writeUInt16LE(nomeBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(dados.length, 20); central.writeUInt32LE(Buffer.byteLength(texto), 24); central.writeUInt16LE(nomeBytes.length, 28); central.writeUInt32LE(posicao, 42);
    locais.push(local, nomeBytes, dados); centrais.push(central, nomeBytes);
    posicao += 30 + nomeBytes.length + dados.length;
  }
  const diretorio = Buffer.concat(centrais), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(Object.keys(arquivos).length, 8); fim.writeUInt16LE(Object.keys(arquivos).length, 10);
  fim.writeUInt32LE(diretorio.length, 12); fim.writeUInt32LE(posicao, 16);
  return Buffer.concat([...locais, diretorio, fim]);
}

// Duas abas: a primeira vazia, a segunda com um título solto, cabeçalho com coluna sem nome,
// texto compartilhado e embutido, número, data (estilo 1), porcentagem (estilo 2) e fórmula.
const EXCEL = xlsx({
  "xl/workbook.xml": '<?xml version="1.0"?><workbook xmlns:r="x"><sheets><sheet name="Capa" sheetId="1" r:id="rId1"/><sheet name="Vendas &amp; metas" sheetId="2" r:id="rId2"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
  "xl/styles.xml": '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="10"/></cellXfs></styleSheet>',
  "xl/sharedStrings.xml": '<sst><si><t>Relatório de vendas</t></si><si><t>Data</t></si><si><t>Vendedor</t></si><si><t>Valor</t></si><si><r><t>Ana </t></r><r><t>&amp; Bia</t></r></si><si><t>Meta</t></si></sst>',
  "xl/worksheets/sheet1.xml": '<worksheet><sheetData/></worksheet>',
  "xl/worksheets/sheet2.xml": '<worksheet><sheetData>'
    + '<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"/>'
    + '<row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" t="s"><v>2</v></c><c r="C3" t="s"><v>3</v></c><c r="D3" t="s"><v>5</v></c><c r="F3" t="inlineStr"><is><t>Obs</t></is></c></row>'
    + '<row r="4"><c r="A4" s="1"><v>46336</v></c><c r="B4" t="s"><v>4</v></c><c r="C4"><v>1234.5</v></c><c r="D4" s="2"><v>0.25</v></c><c r="E4"><v>7</v></c><c r="F4" t="str"><f>A1&amp;"x"</f><v>&lt;b&gt;ok</v></c></row>'
    + '<row r="5"><c r="A5" s="1"><v>46337</v></c><c r="B5" t="inlineStr"><is><t>Caio</t></is></c><c r="C5"><v>10</v></c><c r="D5" s="2"><v>0.5</v></c></row>'
    + '</sheetData></worksheet>',
});

const RAIZ = "/areas-de-trabalho/";
const CSV = "Data;Equipe;Valor;Pessoa\r\n10/11/2026;Marketing;10,50;Ana\r\n11/11/2026;Comercial;20,25;Bia\r\n11/11/2026;Marketing;30,75;Caio\r\n12/11/2026;Marketing;;Ana";
const html = (texto) => texto.replace(/\s+/g, " ");
let app, ana, bia, caio, dora, admin, marketing, financeiro, sequencia = 0;
const caminho = (id, acao = "") => `${RAIZ}${id}/${acao}`;
const linhaArea = (id) => app.banco.um("SELECT * FROM core_areatrabalho WHERE id = ?", [id]);
const bases = (id) => app.banco.consultar("SELECT * FROM core_basearea WHERE area_id = ? ORDER BY id", [id]);

before(async () => {
  app = await subir({ equipeAutomatica: false });
  // A aba nasce em desenvolvimento (só a Administração vê). Os testes abaixo são os da aba
  // já liberada; o último confere a aba trancada.
  await liberarAba(app.banco, "areas", true);
  for (const [login, grupo] of [["ana", "Marketing"], ["bia", "Marketing"], ["caio", "Marketing"], ["dora", "Diretoria"], ["admin", "Administracao"]]) {
    await app.criarConta(login, grupo, { pessoa: login, superusuario: login === "admin" });
  }
  marketing = await app.equipeDeTeste("Marketing", ["ana", "caio", "dora"]);
  financeiro = await app.equipeDeTeste("Financeiro", ["bia"]);
  [ana, bia, caio, dora, admin] = await Promise.all(["ana", "bia", "caio", "dora", "admin"].map(async (login) => {
    const navegador = app.navegador();
    assert.equal((await navegador.entrar(login)).status, 302);
    return navegador;
  }));
});
after(() => app.encerrar());

async function criarArea(quem = ana, extra = {}) {
  await quem.get(`${RAIZ}nova/`);
  const dados = { nome: `Área de teste ${++sequencia}`, descricao: "Dados da equipe", equipe: quem === bia ? financeiro : marketing, cor: "roxo", ...extra };
  const resposta = await quem.post(`${RAIZ}nova/`, dados);
  assert.equal(resposta.status, 302, resposta.texto.slice(-500));
  const id = Number(/\/areas-de-trabalho\/(\d+)\//.exec(resposta.local)?.[1]);
  assert.ok(id);
  return id;
}

async function previa(quem, id, texto = CSV, { nome = "Resultados do mês", arquivo = "equipe.csv", comCsrf = true } = {}) {
  await quem.get(caminho(id, "importar/"));
  const form = new FormData();
  if (comCsrf) form.set("_csrf", quem.csrf);
  form.set("nome", nome);
  form.set("arquivo", new Blob([texto], { type: "text/csv" }), arquivo);
  return quem.pedir(caminho(id, "importar/"), { metodo: "POST", corpo: form });
}

function tokenDa(resposta) {
  assert.equal(resposta.status, 200, resposta.texto.slice(-500));
  const token = /name="token" value="([^"]+)"/.exec(resposta.texto)?.[1];
  assert.ok(token, "a previa oferece token de confirmacao");
  return token;
}

async function importar(quem, id, texto = CSV, extra) {
  const token = tokenDa(await previa(quem, id, texto, extra));
  const resposta = await quem.post(caminho(id, "importar/"), { confirmar: "1", token });
  assert.equal(resposta.status, 302, resposta.texto.slice(-500));
  const base = Number(/\?base=(\d+)/.exec(resposta.local)?.[1]);
  assert.ok(base);
  return base;
}

test("criar area escolhe equipe propria; listagem e detalhe respeitam o setor", async () => {
  const id = await criarArea(ana, { nome: "Indicadores exclusivos Marketing" });
  const outro = await criarArea(bia, { nome: "Indicadores exclusivos Financeiro" });
  assert.equal((await linhaArea(id)).equipe_id, marketing);
  const listagem = await ana.get(RAIZ);
  assert.match(listagem.texto, /Indicadores exclusivos Marketing/);
  assert.doesNotMatch(listagem.texto, /Indicadores exclusivos Financeiro/);
  assert.match((await admin.get(RAIZ)).texto, /Indicadores exclusivos Financeiro/);
  assert.equal((await ana.get(caminho(outro))).status, 404);
  assert.equal((await bia.get(caminho(id))).status, 404);
  assert.equal((await caio.get(caminho(id))).status, 200, "colega da mesma equipe acompanha");
  assert.equal((await admin.get(caminho(outro))).status, 200);
});

test("formulario nao oferece equipe alheia e recusa forja, equipe vazia e falta de CSRF", async () => {
  const formulario = await ana.get(`${RAIZ}nova/`);
  const equipes = formulario.texto.split('name="equipe"')[1].split("</select>")[0];
  assert.match(equipes, new RegExp(`value="${marketing}"`));
  assert.doesNotMatch(equipes, new RegExp(`value="${financeiro}"`));
  const dados = { nome: "Tentativa forjada", descricao: "", equipe: financeiro, cor: "azul" };
  assert.equal((await ana.post(`${RAIZ}nova/`, dados)).status, 400);
  assert.equal((await ana.post(`${RAIZ}nova/`, { ...dados, equipe: "" })).status, 400);
  assert.equal((await ana.post(`${RAIZ}nova/`, { ...dados, equipe: marketing }, { comCsrf: false })).status, 403);
  assert.equal(await app.banco.um("SELECT id FROM core_areatrabalho WHERE nome = ?", [dados.nome]), undefined);
});

test("Diretoria le dashboards da equipe sem botoes nem acesso de gravacao", async () => {
  const id = await criarArea();
  const base = await importar(ana, id);
  const detalhe = await dora.get(caminho(id));
  assert.equal(detalhe.status, 200);
  assert.match(detalhe.texto, /Resultados do mês/);
  assert.doesNotMatch(detalhe.texto, /Importar planilha CSV|Editar área|Excluir esta base|Excluir área/);
  for (const acao of ["editar/", "importar/", "excluir/", `bases/${base}/excluir/`]) {
    assert.equal((await dora.get(caminho(id, acao))).status, 403, acao);
    assert.equal((await dora.post(caminho(id, acao), {})).status, 403, acao);
  }
  assert.equal((await dora.get(`${RAIZ}nova/`)).status, 403);
  assert.equal((await bases(id)).length, 1);
});

test("CSV mostra previa com tipos e nao grava dados antes da confirmacao", async () => {
  const id = await criarArea();
  const resposta = await previa(ana, id);
  assert.match(resposta.texto, /Conferir Resultados do mês/);
  assert.match(html(resposta.texto), /4 linhas · 4 colunas/);
  assert.match(resposta.texto, /Número|Data|Texto/);
  tokenDa(resposta);
  assert.equal((await bases(id)).length, 0);
  assert.match((await ana.get(caminho(id))).texto, /primeira planilha/);
  assert.equal((await previa(ana, id, CSV, { comCsrf: false })).status, 403);
  assert.equal((await bases(id)).length, 0);
});

test("token pertence a conta e area; confirmar uma vez nao permite duplicar nem reutilizar", async () => {
  const id = await criarArea(), outra = await criarArea();
  const token = tokenDa(await previa(ana, id));
  await caio.get(caminho(id));
  assert.equal((await caio.post(caminho(id, "importar/"), { confirmar: "1", token })).status, 400, "colega nao usa previa alheia");
  assert.equal((await ana.post(caminho(outra, "importar/"), { confirmar: "1", token })).status, 400, "token nao muda de area");
  assert.equal((await bases(id)).length, 0);
  assert.equal((await ana.post(caminho(id, "importar/"), { confirmar: "1", token })).status, 302);
  assert.equal((await bases(id)).length, 1);
  assert.equal((await ana.post(caminho(id, "importar/"), { confirmar: "1", token })).status, 400);
  const repetido = tokenDa(await previa(ana, id, CSV, { nome: "Outro nome", arquivo: "outra-exportacao.csv" }));
  const resposta = await ana.post(caminho(id, "importar/"), { confirmar: "1", token: repetido });
  assert.equal(resposta.status, 400);
  assert.match(resposta.texto, /já foi importado|Nenhum dado foi duplicado/);
  assert.equal((await bases(id)).length, 1);
});

test("arquivo que nao e planilha nao cria previa nem base, e a mensagem diz o que enviar", async () => {
  const id = await criarArea();
  const casos = [
    [Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4]), "antiga.xls", /Salvar como/],
    [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 0, 0]), "foto.csv", /não é uma planilha/],
    ["Nome\n<script>malicioso</script>", "script.exe", /Escolha uma planilha/],
    ["Só o título", "curta.csv", /pelo menos uma linha de dados/],
    [Buffer.from("PK\u0003\u0004isto nao e um zip"), "quebrada.xlsx", /Não foi possível ler/],
  ];
  for (const [conteudo, arquivo, mensagem] of casos) {
    const resposta = await previa(ana, id, conteudo, { arquivo });
    assert.equal(resposta.status, 400, arquivo);
    assert.match(resposta.texto, mensagem, arquivo);
    assert.doesNotMatch(resposta.texto, /name="token"/);
    assert.equal((await bases(id)).length, 0);
  }
});

test("planilha baguncada entra: titulo solto, coluna sem nome, titulos repetidos e linhas desiguais", async () => {
  const id = await criarArea();
  const texto = "Comercial - Outubro;;;;\r\n;;;;\r\nNr;Nome;Valor;Valor;;\r\n1;Ana;R$830.95;10\r\n2;Bia;\"1.234,50\";20;obs;sobra\r\nTotal;;2065,45;30\r\n";
  const resposta = await previa(ana, id, texto, { arquivo: "Comercial Interno - Outubro.csv", nome: "" });
  const tela = html(resposta.texto);
  assert.match(tela, /Conferir Comercial Interno - Outubro/);
  assert.match(tela, /3 linhas · 6 colunas/);
  assert.match(tela, /1 linha acima dos títulos foi ignorada/);
  assert.match(tela, /2 colunas sem título receberam nomes/);
  assert.match(tela, /1 título repetido foi numerado/);
  assert.match(tela, /Valor \(2\)/);
  const base = await importar(ana, id, texto, { arquivo: "outubro.txt" });
  const painel = html((await ana.get(`${caminho(id)}?base=${base}&dimensao=1&medida=2`)).texto);
  assert.match(painel, /Ana<\/td><td>830,95<\/td>/, "R$ com ponto decimal e lido como numero");
  assert.match(painel, /Bia<\/td><td>1\.234,50<\/td>/);
});

test("leitor aceita aspas fora de lugar, tabulacao, barra vertical e UTF-16 do Excel", () => {
  assert.deepEqual(lerPlanilha(Buffer.from('Nome,Frase\nAna,ele disse "oi" e saiu\nBia,"aberta\n'), "a.csv").linhas[0], ["Ana", 'ele disse "oi" e saiu']);
  assert.deepEqual(lerPlanilha(Buffer.from("A\tB\n1\t2\n"), "a.tsv").colunas.map((c) => c.tipo), ["numero", "numero"]);
  assert.equal(lerPlanilha(Buffer.from("A|B|C\n1|2|3\n"), "a.txt").colunas.length, 3);
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Nome\tValor\r\nJoão\t1,5\r\n", "utf16le")]);
  assert.deepEqual(lerPlanilha(utf16, "unicode.txt").linhas, [["João", "1,5"]]);
  assert.equal(lerPlanilha(Buffer.from("Data;Valor\n10/11/2026;1\n11/11/2026;2\n12/11/2026;3\n13/11/2026;4\nTotal;10\n"), "t.csv").colunas[0].tipo, "data", "uma linha de total nao tira o tipo da coluna");
});

test(".xlsx do Excel: aba com dados, textos, numero, data, porcentagem e formula so pelo valor", async () => {
  const planilha = lerPlanilha(EXCEL, "vendas.xlsx");
  assert.deepEqual(planilha.colunas.map((c) => [c.titulo, c.tipo]), [["Data", "data"], ["Vendedor", "texto"], ["Valor", "numero"], ["Meta", "numero"], ["Coluna 5", "numero"], ["Obs", "texto"]]);
  assert.deepEqual(planilha.linhas, [["10/11/2026", "Ana & Bia", "1234,5", "25%", "7", "<b>ok"], ["11/11/2026", "Caio", "10", "50%", "", ""]]);
  assert.match(planilha.avisos.join(" "), /2 abas: foi usada “Vendas & metas”/);
  const id = await criarArea();
  const resposta = await previa(ana, id, EXCEL, { arquivo: "vendas.xlsx", nome: "" });
  assert.match(html(resposta.texto), /Conferir vendas/);
  assert.match(resposta.texto, /&lt;b&gt;ok/, "o conteudo da celula sai escapado");
  assert.doesNotMatch(resposta.texto, /<b>ok/);
  const base = await importar(ana, id, EXCEL, { arquivo: "vendas.xlsx" });
  assert.match(html((await ana.get(`${caminho(id)}?base=${base}&dimensao=1&medida=2`)).texto), /Total · Valor<\/span><strong>1\.244,5<\/strong>/);
});

test("modelo e so a estrutura em branco: nenhum dado de exemplo entra na area", async () => {
  const id = await criarArea();
  const vazia = (await ana.get(caminho(id))).texto;
  assert.match(vazia, /Baixar modelo em branco/);
  assert.match(vazia, /Vendas do mês/);
  assert.doesNotMatch(vazia, /Usar este modelo/);
  assert.equal((await ana.post(caminho(id, "modelos/vendas/usar/"), {})).status, 404, "nao existe mais criar base a partir de modelo");
  assert.equal((await bases(id)).length, 0);
  const csv = await ana.get(`${RAIZ}modelos/vendas/baixar/`);
  assert.equal(csv.status, 200);
  assert.equal(csv.texto.replace(/^\uFEFF/, ""), "Data;Vendedor;Canal;Produto;Quantidade;Valor\r\n", "so os titulos, sem linha nenhuma");
  assert.equal((await ana.get(`${RAIZ}modelos/inexistente/baixar/`)).status, 404);
  const emBranco = await previa(ana, id, csv.texto, { arquivo: "modelo-vendas-do-mes.csv" });
  assert.equal(emBranco.status, 400);
  assert.match(emBranco.texto, /pelo menos uma linha de dados/);
  const base = await importar(ana, id, `${csv.texto}10/11/2026;Fernanda;Indicação;Plano A;1;830,95\r\n`, { arquivo: "modelo-vendas-do-mes.csv" });
  const [gravada] = await bases(id);
  assert.deepEqual(JSON.parse(gravada.linhas), [["10/11/2026", "Fernanda", "Indicação", "Plano A", "1", "830,95"]], "so o que estava na planilha");
  const painel = (await ana.get(`${caminho(id)}?base=${base}`)).texto;
  assert.match(painel, /Fernanda/);
  assert.match(painel, /Gráficos prontos/);
  assert.doesNotMatch(painel, /Bruno|Carla|Diego/);
});

test("tipo de grafico e escolha da pessoa; o que os dados nao permitem cai nas barras com aviso", async () => {
  const id = await criarArea();
  const base = await importar(ana, id);
  const ver = async (consulta) => (await ana.get(`${caminho(id)}?base=${base}&${consulta}`)).texto;
  const barras = await ver("dimensao=1&medida=2&grafico=barras");
  assert.match(barras, /class="panel area-barras"/);
  assert.doesNotMatch(barras, /class="pizza"/);
  assert.match(html(barras), /Marketing<\/span>.*?<b>41,25<\/b>/);
  const pizza = await ver("dimensao=1&medida=2&grafico=pizza");
  assert.match(pizza, /class="pizza"/);
  assert.doesNotMatch(pizza, /area-barras/);
  const automatico = await ver("dimensao=1&medida=2");
  assert.match(automatico, /class="pizza"/);
  assert.match(automatico, /area-barras/);
  const trocado = await ver("dimensao=1&medida=2&grafico=linha");
  assert.match(trocado, /precisa de “Agrupar por” numa coluna de data/);
  assert.match(trocado, /area-barras/);
  const tabela = await ver("dimensao=1&medida=2&grafico=tabela");
  assert.doesNotMatch(tabela, /area-barras|class="pizza"/);
  assert.match(tabela, /<option value="tabela" selected>/);
  assert.match(await ver("dimensao=0&medida=2&grafico=xss"), /<option value="auto" selected>/);
});

test("baixar a base devolve o CSV para alterar e importar de novo, so para quem ve a area", async () => {
  const id = await criarArea();
  const base = await importar(ana, id, "Nome;Conta\nAna;=1+1\nBia;\"a;b\"\nCaio;-5");
  const endereco = caminho(id, `bases/${base}/baixar/`);
  const csv = await dora.get(endereco);
  assert.equal(csv.status, 200);
  assert.match(csv.cabecalhos?.get?.("content-disposition") ?? "attachment", /attachment/);
  assert.equal(csv.texto.replace(/^\uFEFF/, ""), "Nome;Conta\r\nAna;'=1+1\r\nBia;\"a;b\"\r\nCaio;-5\r\n", "formula ganha apostrofo; numero negativo fica");
  assert.equal((await bia.get(endereco)).status, 404);
  assert.equal((await ana.get(caminho(id, "bases/999999/baixar/"))).status, 404);
  const outra = await criarArea();
  const voltou = await importar(ana, outra, csv.texto, { arquivo: "editada.csv" });
  assert.ok(voltou);
});

test("dashboard soma e media preservam decimais, busca e filtro funcionam no servidor", async () => {
  const id = await criarArea();
  const base = await importar(ana, id);
  const soma = html((await ana.get(`${caminho(id)}?base=${base}&dimensao=1&medida=2`)).texto);
  assert.match(soma, /Total · Valor<\/span><strong>61,5<\/strong>/);
  assert.match(soma, /Marketing<\/td><td>41,25<\/td>/);
  assert.match(soma, /Comercial<\/td><td>20,25<\/td>/);
  const media = html((await ana.get(`${caminho(id)}?dimensao=1&medida=2&operacao=media`)).texto);
  assert.match(media, /Média · Valor<\/span><strong>20,5<\/strong>/);
  assert.match(media, /Marketing<\/td><td>20,63<\/td>/);
  const filtro = html((await ana.get(`${caminho(id)}?dimensao=1&medida=2&coluna=1&valor=Marketing&busca=Ana`)).texto);
  assert.match(filtro, /Registros no filtro<\/span><strong>2<\/strong>/);
  assert.match(filtro, /Total · Valor<\/span><strong>10,5<\/strong>/);
  const contagem = html((await ana.get(`${caminho(id)}?dimensao=1&medida=contagem`)).texto);
  assert.match(contagem, /Total · Registros<\/span><strong>4<\/strong>/);
  assert.match((await ana.get(`${caminho(id)}?busca=impossivel`)).texto, /Nenhuma linha corresponde aos filtros/);
});

test("trocar base mostra dados certos e IDs de outra area nao podem ser abertos ou apagados", async () => {
  const id = await criarArea(), outra = await criarArea();
  const antiga = await importar(ana, id, "Equipe;Valor\nCampanha antiga;10", { nome: "Base antiga" });
  const nova = await importar(ana, id, "Equipe;Valor\nCampanha nova;25", { nome: "Base nova" });
  const estrangeira = await importar(ana, outra, "Equipe;Valor\nSegredo separado;300");
  const padrao = (await ana.get(caminho(id))).texto;
  assert.match(padrao, /Campanha nova/);
  assert.doesNotMatch(padrao, /Campanha antiga/);
  const escolhida = (await ana.get(`${caminho(id)}?base=${antiga}`)).texto;
  assert.match(escolhida, /Campanha antiga/);
  assert.doesNotMatch(escolhida, /Campanha nova/);
  assert.equal((await ana.get(`${caminho(id)}?base=${estrangeira}`)).status, 404);
  assert.equal((await ana.post(caminho(id, `bases/${estrangeira}/excluir/`))).status, 404);
  assert.equal((await ana.get(`${caminho(id)}?base=nao-e-id`)).status, 404);
  assert.equal((await ana.post(caminho(id, `bases/${nova}/excluir/`))).status, 302);
  assert.deepEqual((await bases(id)).map((b) => b.id), [antiga]);
  assert.equal((await bases(outra)).length, 1);
});

test("nome, descricao, cabecalhos, celulas e nome da base sao escapados no HTML", async () => {
  const id = await criarArea(ana, { nome: '<img src=x onerror="area()">', descricao: "<script>descricao()</script>" });
  const resposta = await previa(ana, id, '"<svg onload=""titulo()"">";Valor\n"<img src=x onerror=""celula()"">";10', { nome: "<script>base()</script>" });
  assert.equal(resposta.status, 200);
  assert.match(resposta.texto, /&lt;script&gt;base\(\)&lt;\/script&gt;/);
  const token = tokenDa(resposta);
  assert.equal((await ana.post(caminho(id, "importar/"), { confirmar: "1", token })).status, 302);
  const detalhe = (await ana.get(caminho(id))).texto;
  assert.match(detalhe, /&lt;script&gt;descricao\(\)&lt;\/script&gt;/);
  assert.match(detalhe, /&lt;img src=x onerror=&quot;celula\(\)&quot;&gt;/);
  assert.doesNotMatch(detalhe, /<script>base\(\)|<svg onload="titulo|<img src=x onerror="(?:area|celula)/);
});

test("editar exige versao atual e equipe permitida; exclusao remove area e bases", async () => {
  const id = await criarArea();
  const base = await importar(ana, id);
  const atual = await linhaArea(id);
  const dados = { nome: "Área atualizada", descricao: "Nova descrição", equipe: marketing, cor: "verde", versao: atual.atualizado_em };
  await ana.get(caminho(id, "editar/"));
  assert.equal((await ana.post(caminho(id, "editar/"), { ...dados, equipe: financeiro })).status, 400);
  assert.equal((await ana.post(caminho(id, "editar/"), { ...dados, versao: "2000-01-01 00:00:00.000000" })).status, 409);
  assert.notEqual((await linhaArea(id)).nome, dados.nome);
  assert.equal((await ana.post(caminho(id, "editar/"), dados)).status, 302);
  assert.equal((await linhaArea(id)).nome, dados.nome);
  for (const acao of ["editar/", "importar/", "excluir/", `bases/${base}/excluir/`]) {
    assert.equal((await bia.get(caminho(id, acao))).status, 404, acao);
    assert.equal((await bia.post(caminho(id, acao), dados)).status, 404, acao);
  }
  assert.equal((await ana.post(caminho(id, "excluir/"), {}, { comCsrf: false })).status, 403);
  assert.equal((await ana.post(caminho(id, "excluir/"))).status, 302);
  assert.equal(await linhaArea(id), undefined);
  assert.equal((await bases(id)).length, 0);
  assert.equal((await ana.get(caminho(id))).status, 404);
});

test("aba bloqueada barra paginas, importacao e acoes mesmo com area da equipe", async () => {
  const id = await criarArea();
  await app.banco.inserir("core_equipeaba", { equipe_id: marketing, aba: "areas", liberada: 0, atualizado_em: "2026-11-10 00:00:00.000000" }, { retorno: null });
  try {
    for (const rota of [RAIZ, `${RAIZ}nova/`, caminho(id), caminho(id, "editar/"), caminho(id, "importar/"), caminho(id, "excluir/")]) {
      assert.equal((await ana.get(rota)).status, 404, rota);
      assert.equal((await ana.post(rota, {})).status, 404, rota);
    }
    assert.equal((await admin.get(caminho(id))).status, 200, "superusuario conserva acesso");
    assert.ok(await linhaArea(id));
    const eventos = await abrirEventos(app.base, ana.cookies, `assuntos=areas,area:${id},equipe`);
    try {
      app.hub.publicar(`area:${id}`, { privado: "area-bloqueada" });
      app.hub.publicar("areas", { privado: "aba-bloqueada" });
      app.hub.publicar("equipe", { marcador: "barreira-da-aba" });
      assert.ok(await eventos.esperar((lista) => lista.some((e) => e.dados.marcador === "barreira-da-aba")));
      assert.equal(eventos.eventos.filter((e) => e.dados.privado).length, 0);
    } finally { await eventos.fechar(); }
  } finally { await app.banco.executar("DELETE FROM core_equipeaba WHERE equipe_id = ? AND aba = ?", [marketing, "areas"]); }
});

test("SSE ignora area privada de outra equipe e sinaliza atualizacoes para quem tem acesso", async () => {
  const id = await criarArea(bia);
  const assunto = `area:${id}`;
  const deFora = await abrirEventos(app.base, ana.cookies, `assuntos=${assunto},areas`);
  const daEquipe = await abrirEventos(app.base, bia.cookies, `assuntos=${assunto},areas`);
  try {
    app.hub.publicar(assunto, { privado: "dado do financeiro" });
    app.hub.publicar("areas", { marcador: "fim-do-teste" });
    assert.ok(await daEquipe.esperar((eventos) => eventos.some((e) => e.evento === "mudou" && e.dados.privado)));
    assert.ok(await deFora.esperar((eventos) => eventos.some((e) => e.dados.marcador === "fim-do-teste")));
    assert.equal(deFora.eventos.filter((e) => e.dados.privado).length, 0);
    assert.equal(deFora.eventos.filter((e) => e.evento === "mudou" && e.dados.assunto === assunto).length, 0);
  } finally { await Promise.all([deFora.fechar(), daEquipe.fechar()]); }
});

test("SSE acompanha exclusao da base, mudanca de equipe e exclusao da area pelas rotas reais", async () => {
  const id = await criarArea();
  const base = await importar(ana, id);
  const assunto = `area:${id}`;
  const antigaEquipe = await abrirEventos(app.base, dora.cookies, `assuntos=${assunto}`);
  let novaEquipe = null;
  const recebeu = (tipo) => (eventos) => eventos.some((e) => e.evento === "mudou" && e.dados.assunto === assunto && e.dados.novidade?.tipo === tipo);
  try {
    await admin.get(caminho(id));
    assert.equal((await admin.post(caminho(id, `bases/${base}/excluir/`))).status, 302);
    assert.ok(await antigaEquipe.esperar(recebeu("base_excluida")));
    const apagouBase = antigaEquipe.eventos.find((e) => e.dados.novidade?.tipo === "base_excluida");
    assert.deepEqual(apagouBase.dados.novidade, { tipo: "base_excluida", base });
    assert.equal((await bases(id)).length, 0);

    const atual = await linhaArea(id);
    await admin.get(caminho(id, "editar/"));
    assert.equal((await admin.post(caminho(id, "editar/"), {
      nome: atual.nome, descricao: atual.descricao, cor: atual.cor, equipe: financeiro, versao: atual.atualizado_em,
    })).status, 302);
    assert.ok(await antigaEquipe.esperar(recebeu("area_equipe_alterada")));
    assert.equal((await dora.get(caminho(id))).status, 404, "a antiga equipe perde acesso depois da transferencia");
    assert.equal((await bia.get(caminho(id))).status, 200, "a nova equipe recebe o acesso");

    novaEquipe = await abrirEventos(app.base, bia.cookies, `assuntos=${assunto}`);
    assert.equal((await admin.post(caminho(id, "excluir/"))).status, 302);
    assert.ok(await novaEquipe.esperar(recebeu("area_excluida")));
    const apagouArea = novaEquipe.eventos.find((e) => e.dados.novidade?.tipo === "area_excluida");
    assert.deepEqual(apagouArea.dados.novidade, { tipo: "area_excluida", base: null });
    assert.equal((await bia.get(caminho(id))).status, 404);
  } finally {
    await antigaEquipe.fechar();
    if (novaEquipe) await novaEquipe.fechar();
  }
});

test("em desenvolvimento: so a Administracao ve a aba, mesmo com a equipe marcada em Abas por equipe", async () => {
  const id = await criarArea();
  const base = await importar(ana, id);
  await app.criarConta("gestora", "Administracao", { pessoa: "gestora" });
  const gestora = app.navegador();
  assert.equal((await gestora.entrar("gestora")).status, 302);
  try {
    await liberarAba(app.banco, "areas", false);
    // A equipe com a aba marcada explicitamente continua sem ver.
    await app.banco.executar("DELETE FROM core_equipeaba WHERE equipe_id = ? AND aba = 'areas'", [marketing]);
    await app.banco.executar("INSERT INTO core_equipeaba (equipe_id, aba, liberada, atualizado_em) VALUES (?, ?, 1, ?)", [marketing, "areas", new Date().toISOString()]);
    for (const quem of [ana, dora, bia]) {
      assert.equal((await quem.get(RAIZ)).status, 404);
      assert.equal((await quem.get(caminho(id))).status, 404);
      assert.equal((await quem.get(caminho(id, `bases/${base}/baixar/`))).status, 404);
      assert.equal((await quem.get(`${RAIZ}modelos/vendas/baixar/`)).status, 404);
      assert.doesNotMatch((await quem.get("/agenda/")).texto, /href="\/areas-de-trabalho\/"/, "some do menu");
    }
    assert.equal((await previa(ana, id)).status, 404, "importar tambem e barrado");
    for (const quem of [admin, gestora]) {
      assert.equal((await quem.get(caminho(id))).status, 200);
      assert.match((await quem.get("/agenda/")).texto, /href="\/areas-de-trabalho\/"/);
    }
    const abas = (await admin.get(`/administracao/equipes/${marketing}/abas/`)).texto;
    assert.match(abas, /Em desenvolvimento: só a Administração vê/);
    assert.match(abas, /<input type="checkbox" name="abas" value="areas"\s+disabled>/);
    assert.match((await admin.get("/administracao/")).texto, /só a Administração vê, nenhuma equipe/);
  } finally {
    await app.banco.executar("DELETE FROM core_equipeaba WHERE equipe_id = ?", [marketing]);
    await liberarAba(app.banco, "areas", true);
  }
  assert.equal((await ana.get(caminho(id))).status, 200, "liberada pelo superusuario, volta para a equipe");
});
