// "Ana moveu a demanda X para Aprovacao": a frase viaja junto com o aviso de
// tempo real, para a tela dos OUTROS mostrar. E o menu do celular esta na pagina.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { criarServicos } from "../backend/dominio/servicos.js";
import * as repo from "../backend/dominio/repositorio.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app;
let ana;
let leitor;
let idDaAna;

before(async () => {
  app = await subir();
  idDaAna = await app.criarConta("ana", "Marketing", { pessoa: "Ana Souza" });
  await app.criarConta("leitor", "Diretoria");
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
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, "assuntos=demandas,visao");
    await ana.get("/demandas/nova/");
    await ana.post("/demandas/nova/", { titulo: "Carrossel de outubro", etapa: "backlog", prioridade: "media" });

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

  test("mover de etapa diz para onde foi", async () => {
    const id = await repo.inserir(app.banco, "demanda", { titulo: "Vídeo do <b>podcast</b>", etapa: "producao", observacoes: "" });
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, "assuntos=demandas");
    await ana.get("/demandas/");
    const r = await ana.post(`/demandas/${id}/mover/`, { para: "aprovacao", de: "producao" });
    assert.ok(r.status < 400, `mover respondeu ${r.status}`);

    assert.ok(await chegou(fluxo));
    // o titulo vai como texto puro: quem o mostra usa textContent, nunca HTML
    assert.equal(novidades(fluxo)[0].texto, "Ana Souza moveu a demanda “Vídeo do <b>podcast</b>” para Aprovação");
    await fluxo.fechar();
  });

  test("mudar o dia de um item da agenda diz o dia novo", async () => {
    const id = await repo.inserir(app.banco, "itemagenda", { titulo: "Live de terça", tipo: "live", data: "2026-10-06", observacoes: "" });
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, "assuntos=agenda");
    await ana.get("/agenda/");
    await ana.post(`/agenda/${id}/mover/`, { data: "2026-10-08", de: "2026-10-06" });
    assert.ok(await chegou(fluxo));
    assert.equal(novidades(fluxo)[0].texto, "Ana Souza passou o item da agenda “Live de terça” para 08/10/2026");
    await fluxo.fechar();
  });

  test("gravacao fora de um pedido (comando, coleta) avisa sem frase", async () => {
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, "assuntos=demandas");
    await criarServicos({ banco: app.banco, hub: app.hub }).criar("demanda", { titulo: "Do sistema", etapa: "backlog", observacoes: "" });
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
    // as abas continuam dentro do menu: sem JavaScript, e a linha que rola de lado
    assert.match(t, /id="menu-principal">[\s\S]*class="navtopo-abas"[\s\S]*class="navtopo-conta"/);
  });
});
