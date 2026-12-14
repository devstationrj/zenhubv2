// "Ana moveu “X” para Feito": a frase viaja junto com o aviso de tempo real,
// para a tela dos OUTROS mostrar. E o menu do celular esta na pagina.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { criarGravacoesDosQuadros } from "../backend/dominio/quadros.js";
import * as repo from "../backend/dominio/repositorio.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app;
let ana;
let leitor;
let idDaAna;
let idDoLeitor;
let quadro;
let aFazer;
let feito;

before(async () => {
  app = await subir();
  idDaAna = await app.criarConta("ana", "Marketing", { pessoa: "Ana Souza" });
  idDoLeitor = await app.criarConta("leitor", "Diretoria");
  // O quadro da Ana, compartilhado com o leitor so para ver: ele acompanha, nao mexe.
  quadro = await repo.inserir(app.banco, "quadro", { nome: "Quadro da Ana", dono: idDaAna });
  aFazer = await repo.inserir(app.banco, "lista", { nome: "A fazer", quadro, posicao: 0 });
  feito = await repo.inserir(app.banco, "lista", { nome: "Feito", quadro, posicao: 1 });
  await app.banco.inserir("core_quadromembro", { quadro_id: quadro, usuario_id: idDoLeitor, pode_editar: 0 });
  ana = app.navegador();
  leitor = app.navegador();
  await ana.entrar("ana");
  await leitor.entrar("leitor");
});
after(() => app.encerrar());

const novidades = (fluxo) => fluxo.eventos.filter((e) => e.evento === "mudou" && e.dados.novidade).map((e) => e.dados.novidade);
const chegou = (fluxo) => fluxo.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.novidade), 3000);

describe("a frase de quem mexeu", () => {
  test("criar uma demanda avisa os outros com o nome de quem criou e o titulo", async () => {
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, `assuntos=quadro:${quadro},meus-quadros:${idDoLeitor}`);
    await ana.get(`/demandas/cartoes/novo/?lista=${aFazer}`);
    await ana.post("/demandas/cartoes/novo/", { titulo: "Carrossel de outubro", lista: String(aFazer), prioridade: "media" });

    assert.ok(await chegou(fluxo));
    await new Promise((ok) => setTimeout(ok, 80));
    const todas = novidades(fluxo);
    assert.equal(todas[0].texto, "Ana Souza criou a demanda “Carrossel de outubro”");
    assert.equal(todas[0].por, idDaAna);
    // dois assuntos acompanhados, dois avisos — com o mesmo id, para a tela mostrar um so
    assert.equal(todas.length, 2);
    assert.equal(new Set(todas.map((n) => n.id)).size, 1);
    await fluxo.fechar();
  });

  test("mover de lista diz para onde foi", async () => {
    const id = await repo.inserir(app.banco, "cartao", { titulo: "Vídeo do <b>podcast</b>", tipo: "demanda", lista: aFazer, posicao: 5 });
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, `assuntos=quadro:${quadro}`);
    await ana.get(`/demandas/${quadro}/`);
    const r = await ana.post(`/demandas/cartoes/${id}/mover/`, { lista: String(feito), de: String(aFazer) });
    assert.ok(r.status < 400, `mover respondeu ${r.status}`);

    assert.ok(await chegou(fluxo));
    // o titulo vai como texto puro: quem o mostra usa textContent, nunca HTML
    assert.equal(novidades(fluxo)[0].texto, "Ana Souza moveu “Vídeo do <b>podcast</b>” para Feito");
    await fluxo.fechar();
  });

  test("mudar o dia atualiza a agenda sem divulgar títulos pelo assunto global", async () => {
    const id = await repo.inserir(app.banco, "itemagenda", { titulo: "Live de terça", tipo: "live", data: "2026-10-06", observacoes: "" });
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, "assuntos=agenda");
    await ana.get("/agenda/");
    await ana.post(`/agenda/${id}/mover/`, { data: "2026-10-08", de: "2026-10-06" });
    assert.ok(await fluxo.esperar((ev) => ev.some((e) => e.evento === "mudou"), 3000));
    assert.deepEqual(novidades(fluxo), []);
    await fluxo.fechar();
  });

  test("gravacao fora de um pedido (comando, coleta) avisa sem frase", async () => {
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, `assuntos=quadro:${quadro}`);
    await criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub }).criarCartao({ titulo: "Do sistema", tipo: "demanda", lista: aFazer }, { id: idDaAna });
    assert.ok(await fluxo.esperar((ev) => ev.some((e) => e.evento === "mudou"), 3000));
    assert.deepEqual(novidades(fluxo), []);
    await fluxo.fechar();
  });
});

describe("menu do celular", () => {
  test("a pagina traz o botao, a gaveta e o id de quem esta logado", async () => {
    const t = (await ana.get("/")).texto;
    assert.match(t, /<button class="menu-botao" type="button" data-menu-abrir aria-controls="menu-principal" aria-expanded="false"/);
    assert.match(t, /<div class="navtopo-menu" id="menu-principal">/);
    assert.match(t, new RegExp(`<meta name="usuario-id" content="${idDaAna}">`));
    // As abas ficam na gaveta; a conta única fica junto dos atalhos do topo.
    assert.match(t, /id="menu-principal">[\s\S]*class="navtopo-abas"/);
    assert.doesNotMatch(t, /class="navtopo-conta"/);
    assert.equal([...t.matchAll(/\bdata-conta-topo(?=[\s>])/g)].length, 1);
    const topo=t.slice(t.indexOf('<header class="barra-topo"'),t.indexOf("</header>",t.indexOf('<header class="barra-topo"')));
    assert.match(topo, /data-shell-tools[\s\S]*data-conta-topo/);
    assert.match(topo, /href="\/contas\/perfil\/"[^>]*>[\s\S]*Meu perfil/);
    assert.match(topo, /href="\/contas\/sessoes\/"[^>]*>[\s\S]*Segurança/);
    assert.match(topo, /<form method="post" action="\/contas\/sair\/"[\s\S]*name="_csrf" value="[^"]+"[\s\S]*<span>Sair<\/span>/);
    assert.doesNotMatch(topo, /aria-label="Nova demanda"/);
  });
});
