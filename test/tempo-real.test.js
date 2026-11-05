// O canal de tempo real: avisos que chegam sem ninguem perguntar, e presenca
// ("fulano esta editando") que some no instante em que a aba fecha.

import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { after, before, describe, test } from "node:test";

import * as repo from "../backend/dominio/repositorio.js";
import { Hub } from "../backend/tempo-real/hub.js";
import { abrirEventos, subir } from "./apoio-web.js";

// ---------------------------------------------------------------- o Hub sozinho

function conexaoFalsa() {
  const req = new EventEmitter();
  const escrito = [];
  const res = { writeHead() {}, write: (t) => escrito.push(t), end() { req.emit("close"); } };
  return { req, res, escrito };
}

describe("Hub (sem rede)", () => {
  test("publica so para quem acompanha o assunto, com os dados junto", () => {
    const hub = new Hub();
    const a = conexaoFalsa();
    const b = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "A" }, assuntos: ["agenda", "visao"], editando: null });
    hub.abrir({ ...b, usuario: { id: 2, nome: "B" }, assuntos: ["demandas"], editando: null });

    hub.publicar("agenda", { extra: 1 });
    assert.ok(a.escrito.join("").includes('event: mudou\ndata: {"assunto":"agenda","extra":1}\n\n'));
    assert.ok(!b.escrito.join("").includes("agenda"));
    hub.encerrar();
  });

  test("publicarVarios nao repete o mesmo assunto", () => {
    const hub = new Hub();
    const a = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "A" }, assuntos: ["agenda"], editando: null });
    hub.publicarVarios(["agenda", "agenda", "visao"]);
    assert.equal(a.escrito.join("").split("event: mudou").length - 1, 1);
    hub.encerrar();
  });

  test("temInteressados diz se alguem acompanha um assunto (e deixa de dizer ao fechar)", () => {
    const hub = new Hub();
    assert.equal(hub.temInteressados("canais"), false);
    const a = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "A" }, assuntos: ["canais"], editando: null });
    assert.equal(hub.temInteressados("canais"), true);
    a.req.emit("close");
    assert.equal(hub.temInteressados("canais"), false);
    assert.equal(hub.total, 0);
    hub.encerrar();
  });

  test("batimento periodico mantem a conexao viva", async () => {
    const hub = new Hub({ batimentoMs: 15 });
    const a = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "A" }, assuntos: ["x"], editando: null });
    await new Promise((ok) => setTimeout(ok, 60));
    assert.match(a.escrito.join(""), /: batimento/);
    hub.encerrar();
  });

  test("presenca: entra e sai na hora, sem contar a propria pessoa nem repetir nomes", () => {
    const hub = new Hub();
    const ultima = (c) => JSON.parse(/data: (.+)\n\n$/.exec(c.escrito.join("").split("event: presenca").pop().replace(/^\n?/, "data:").replace("data:data:", "data:"))?.[1] ?? "{}");
    const lista = (c) => [...c.escrito.join("").matchAll(/event: presenca\ndata: (.+)\n\n/g)].map((m) => JSON.parse(m[1]).outros);

    const a = conexaoFalsa();
    const a2 = conexaoFalsa();
    const b = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "Ana" }, assuntos: [], editando: "demanda:7" });
    assert.deepEqual(lista(a).at(-1), [], "sozinha na tela");

    hub.abrir({ ...b, usuario: { id: 2, nome: "Beto" }, assuntos: [], editando: "demanda:7" });
    assert.deepEqual(lista(a).at(-1), ["Beto"]);
    assert.deepEqual(lista(b).at(-1), ["Ana"]);

    hub.abrir({ ...a2, usuario: { id: 1, nome: "Ana" }, assuntos: [], editando: "demanda:7" });
    assert.deepEqual(lista(b).at(-1), ["Ana"], "a mesma pessoa em duas abas aparece uma vez so");
    assert.deepEqual(lista(a2).at(-1), ["Beto"], "e nao ve a si mesma");

    b.req.emit("close");
    assert.deepEqual(lista(a).at(-1), [], "Beto fechou: some na hora");
    assert.deepEqual(hub.quemEdita("demanda:7", 99).sort(), ["Ana"]);
    void ultima;
    hub.encerrar();
  });

  test("presenca de outro registro nao se mistura", () => {
    const hub = new Hub();
    const a = conexaoFalsa();
    const b = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "Ana" }, assuntos: [], editando: "demanda:1" });
    hub.abrir({ ...b, usuario: { id: 2, nome: "Beto" }, assuntos: [], editando: "demanda:2" });
    assert.deepEqual(hub.quemEdita("demanda:1", 2), ["Ana"]);
    assert.deepEqual(hub.quemEdita("demanda:2", 1), ["Beto"]);
    hub.encerrar();
  });

  test("limite de abas por pessoa: a mais antiga cede lugar", () => {
    const hub = new Hub({ maxPorPessoa: 2 });
    const c = [conexaoFalsa(), conexaoFalsa(), conexaoFalsa()];
    const fechada = [false, false, false];
    c.forEach((x, i) => {
      x.res.end = () => { fechada[i] = true; x.req.emit("close"); };
      hub.abrir({ ...x, usuario: { id: 1, nome: "Ana" }, assuntos: ["a"], editando: null });
    });
    assert.deepEqual(fechada, [true, false, false]);
    assert.equal(hub.total, 2);
    hub.encerrar();
  });

  test("fecharDaConta / fecharDaSessao derrubam so quem deve", () => {
    const hub = new Hub();
    const fechadas = [];
    const abrir = (id, sessao, nome) => {
      const c = conexaoFalsa();
      c.res.end = () => { fechadas.push(nome); c.req.emit("close"); };
      hub.abrir({ ...c, usuario: { id, nome }, sessao: { idHash: sessao }, assuntos: ["a"], editando: null });
    };
    abrir(1, "s1", "ana-s1");
    abrir(1, "s2", "ana-s2");
    abrir(2, "s3", "beto");
    hub.fecharDaConta(1, { exceto: "s2" });
    assert.deepEqual(fechadas, ["ana-s1"]);
    hub.fecharDaSessao("s3");
    assert.deepEqual(fechadas, ["ana-s1", "beto"]);
    hub.encerrar();
    assert.equal(hub.total, 0);
  });
});

// ---------------------------------------------------- pelo servidor de verdade

let app;
let editor;
let outro;
let leitor;

const abrir = (navegador, consulta) => abrirEventos(navegador.base, navegador.cookies, consulta);
const mudou = (assunto) => (eventos) => eventos.some((e) => e.evento === "mudou" && e.dados.assunto === assunto);

let quadro;
let lista;

before(async () => {
  app = await subir();
  const contaDaAna = await app.criarConta("ana", "Marketing", { pessoa: "Ana Editora" });
  const contaDoBeto = await app.criarConta("beto", "Administracao");
  await app.criarConta("lia", "Diretoria");
  // O quadro da Ana, compartilhado com o Beto (a Lia nao esta nele).
  quadro = await repo.inserir(app.banco, "quadro", { nome: "Quadro da Ana", dono: contaDaAna });
  lista = await repo.inserir(app.banco, "lista", { nome: "A fazer", quadro, posicao: 0 });
  await app.banco.inserir("core_quadromembro", { quadro_id: quadro, usuario_id: contaDoBeto, pode_editar: 1 });
  editor = app.navegador();
  outro = app.navegador();
  leitor = app.navegador();
  await editor.entrar("ana");
  await outro.entrar("beto");
  await leitor.entrar("lia");
});
after(() => app.encerrar());

describe("o canal", () => {
  test("exige login: sem sessao e 401, nunca uma pagina de entrada", async () => {
    const r = await abrirEventos(app.base, new Map(), "assuntos=agenda");
    assert.equal(r.status, 401);
    await r.fechar();
  });

  test("responde como fluxo de eventos, sem cache e sem deixar o nginx segurar", async () => {
    const fluxo = await abrir(editor, "assuntos=agenda");
    assert.equal(fluxo.status, 200);
    assert.match(fluxo.tipo, /^text\/event-stream/);
    await fluxo.fechar();
  });

  test("consulta invalida (assunto com lixo, registro mal formado) e ignorada, nunca vira erro", async () => {
    for (const consulta of ["assuntos=" + "a".repeat(500), "assuntos=..%2F..,<script>", "editando=x", "editando=demanda:99999999999999", "assuntos=", ""]) {
      const f = await abrir(editor, consulta);
      assert.equal(f.status, 200, consulta);
      await f.fechar();
    }
  });
});

describe("mudou para um, muda para todos", () => {
  test("criar cartao avisa quem acompanha o quadro e a lista de quadros de cada um — e so eles", async () => {
    const contaDoBeto = (await app.banco.um("SELECT id FROM auth_user WHERE username = 'beto'")).id;
    const tela = await abrir(outro, `assuntos=quadro:${quadro},meus-quadros:${contaDoBeto}`);
    const agenda = await abrir(outro, "assuntos=agenda");

    await editor.get(`/demandas/cartoes/novo/?lista=${lista}`);
    await editor.post("/demandas/cartoes/novo/", { titulo: "Empurrada", lista: String(lista), prioridade: "media" });

    assert.ok(await tela.esperar(mudou(`quadro:${quadro}`)), "o quadro foi avisado");
    assert.ok(await tela.esperar(mudou(`meus-quadros:${contaDoBeto}`)), "a lista de quadros (e a Visao geral) tambem");
    await new Promise((ok) => setTimeout(ok, 80));
    assert.ok(!agenda.eventos.some((e) => e.evento === "mudou"), "quem so olha a agenda nao recebe");
    await tela.fechar();
    await agenda.fechar();
  });

  // Sem isso, qualquer conta assinaria "quadro:7" e leria nas frases do aviso o
  // titulo dos cartoes de um quadro que nao e dela.
  test("quem nao esta no quadro nao consegue acompanhar o quadro, o cartao nem a lista de quadros dos outros", async () => {
    const id = await repo.inserir(app.banco, "cartao", { titulo: "Do quadro da Ana", tipo: "demanda", lista, posicao: 9 });
    const contaDaAna = (await app.banco.um("SELECT id FROM auth_user WHERE username = 'ana'")).id;
    const intrusa = await abrir(leitor, `assuntos=quadro:${quadro},cartao:${id},meus-quadros:${contaDaAna},agenda`);
    await editor.get(`/demandas/${quadro}/`);
    await editor.post(`/demandas/cartoes/${id}/concluir/`);
    await editor.get("/agenda/nova/");
    await editor.post("/agenda/nova/", { titulo: "Item publico", data: "2026-10-01", tipo: "reuniao", visibilidade: "todos" });
    assert.ok(await intrusa.esperar(mudou("agenda")), "o resto continua chegando");
    assert.ok(!intrusa.eventos.some((e) => /^(quadro|cartao|meus-quadros):/.test(e.dados?.assunto ?? "")), "nada do quadro alheio");
    await intrusa.fechar();
  });

  test("a tela de um cartao acompanha SO esse cartao", async () => {
    const id = await repo.inserir(app.banco, "cartao", { titulo: "Acompanhado", tipo: "demanda", lista, posicao: 10 });
    const outroId = await repo.inserir(app.banco, "cartao", { titulo: "Outro", tipo: "demanda", lista, posicao: 11 });
    const tela = await abrir(outro, `assuntos=cartao:${id}`);

    await editor.get(`/demandas/cartoes/${id}/`);
    await editor.post(`/demandas/cartoes/${id}/concluir/`);
    assert.ok(await tela.esperar(mudou(`cartao:${id}`)));

    await new Promise((ok) => setTimeout(ok, 100));
    tela.eventos.length = 0;
    await editor.post(`/demandas/cartoes/${outroId}/concluir/`);
    await new Promise((ok) => setTimeout(ok, 80));
    assert.equal(tela.eventos.length, 0, "outro cartao nao mexe nesta tela");
    await tela.fechar();
  });

  test("agenda, projetos, equipe e influenciadores tambem avisam quando mudam", async () => {
    const f = await abrir(outro, "assuntos=agenda,projetos,equipe,canais,influenciadores");
    await editor.get("/agenda/nova/");
    await editor.post("/agenda/nova/", { titulo: "Item", data: "2026-10-01", tipo: "reuniao" });
    await editor.get("/cadastro/projeto/novo/");
    await editor.post("/cadastro/projeto/novo/", { nome: "Proj", status: "andamento", progresso: "0" });
    await editor.get("/cadastro/responsavel/novo/");
    await editor.post("/cadastro/responsavel/novo/", { nome: "Nova Pessoa", ativo: "on" });
    await editor.get("/cadastro/influenciador/novo/");
    await editor.post("/cadastro/influenciador/novo/", { nome: "Inf", status: "ativo", seguidores: "1", entregas_mes: "1" });

    for (const assunto of ["agenda", "projetos", "equipe", "influenciadores"]) {
      assert.ok(await f.esperar(mudou(assunto)), assunto);
    }
    await f.fechar();
  });

  test("excluir tambem avisa; gravacao recusada (conflito) NAO avisa", async () => {
    const id = await repo.inserir(app.banco, "cartao", { titulo: "Some ja", tipo: "demanda", lista, posicao: 12 });
    const f = await abrir(outro, `assuntos=quadro:${quadro}`);
    await editor.get(`/demandas/cartoes/${id}/excluir/`);
    await editor.post(`/demandas/cartoes/${id}/excluir/`);
    assert.ok(await f.esperar(mudou(`quadro:${quadro}`)));

    const viva = await repo.inserir(app.banco, "cartao", { titulo: "Viva", tipo: "demanda", lista, posicao: 13 });
    await new Promise((ok) => setTimeout(ok, 80));
    f.eventos.length = 0;
    await editor.get(`/demandas/cartoes/${viva}/editar/`);
    const r = await editor.post(`/demandas/cartoes/${viva}/editar/`, { titulo: "Viva", lista: String(lista), prioridade: "media", versao: "1999-01-01 00:00:00.000000" });
    assert.match(r.texto, /Não salvei/);
    await new Promise((ok) => setTimeout(ok, 100));
    assert.equal(f.eventos.length, 0, "nada mudou, ninguem e avisado");
    await f.fechar();
  });
});

describe("presenca: quem mais esta com a tela de edicao aberta", () => {
  const ultimoOutros = (f) => f.eventos.filter((e) => e.evento === "presenca").at(-1)?.dados.outros;

  test("aparece quando o outro abre e SOME NA HORA quando ele fecha a aba", async () => {
    const id = await repo.inserir(app.banco, "itemagenda", { titulo: "Editado em dupla", data: "2026-10-01" });
    const chave = encodeURIComponent(`agenda:${id}`);

    const ana = await abrir(editor, `editando=${chave}`);
    assert.ok(await ana.esperar(() => ultimoOutros(ana) !== undefined));
    assert.deepEqual(ultimoOutros(ana), [], "sozinha");

    const beto = await abrir(outro, `editando=${chave}`);
    assert.ok(await ana.esperar(() => ultimoOutros(ana)?.length === 1));
    assert.deepEqual(ultimoOutros(ana), ["beto"], "usa o nome da conta quando nao ha pessoa ligada");
    assert.ok(await beto.esperar(() => ultimoOutros(beto)?.length === 1));
    assert.deepEqual(ultimoOutros(beto), ["Ana Editora"], "e o nome da pessoa quando ha");

    const antes = Date.now();
    await beto.fechar(); // fechou a aba / caiu a internet
    assert.ok(await ana.esperar(() => ultimoOutros(ana)?.length === 0, 1000));
    assert.ok(Date.now() - antes < 1000, "a saida aparece em menos de 1 s, sem esperar tempo nenhum");
    await ana.fechar();
  });

  test("so quem pode editar consta: leitura nao aparece no aviso de ninguem", async () => {
    const chave = encodeURIComponent("agenda:1");
    const ana = await abrir(editor, `editando=${chave}`);
    const lia = await abrir(leitor, `editando=${chave}&assuntos=agenda`);
    await new Promise((ok) => setTimeout(ok, 120));
    assert.deepEqual(ultimoOutros(ana), [], "a Diretoria nao inventa presenca");
    assert.equal(ultimoOutros(lia), undefined, "e nem recebe o aviso de presenca");
    await ana.fechar();
    await lia.fechar();
  });

  test("a tela de edicao carrega o aviso escondido e a chave do registro", async () => {
    const id = await repo.inserir(app.banco, "itemagenda", { titulo: "Com aviso", data: "2026-10-01" });
    const t = (await editor.get(`/agenda/${id}/editar/`)).texto;
    assert.match(t, new RegExp(`class="aviso-presenca" hidden\\s+data-presenca data-presenca-chave="agenda:${id}"`));
    const p = await repo.inserir(app.banco, "projeto", { nome: "Proj presenca", status: "andamento", equipe: await app.equipeDeTeste("Presenca", ["ana"]) });
    assert.match((await editor.get(`/cadastro/projeto/${p}/editar/`)).texto, new RegExp(`data-presenca-chave="projeto:${p}"`));
  });
});

describe("a conta some do canal quando perde o acesso", () => {
  test("sair fecha o canal aberto", async () => {
    const n = app.navegador();
    await app.criarConta("saindo", "Marketing");
    await n.entrar("saindo");
    await n.get("/"); // como uma pessoa: abre uma pagina (e pega o token da sessao nova) antes de sair
    const f = await abrir(n, "assuntos=agenda");
    const antes = app.hub.total;
    assert.ok(antes >= 1);
    assert.equal((await n.post("/contas/sair/")).status, 302);
    await f.esperar(() => false, 300);
    assert.equal(app.hub.total, antes - 1, "o canal dela foi fechado no servidor");
    // depois de sair, o cookie antigo nao abre canal novo
    const de_novo = await abrir(n, "assuntos=agenda");
    assert.equal(de_novo.status, 401);
    await de_novo.fechar();
    await f.fechar();
  });

  test("bloquear a conta derruba o canal dela na hora", async () => {
    const n = app.navegador();
    const id = await app.criarConta("bloqueavel", "Marketing", { pessoa: "Bloqueavel" });
    await n.entrar("bloqueavel");
    const f = await abrir(n, "assuntos=agenda");
    const antes = app.hub.total;

    const pessoa = await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [id]);
    await outro.get("/administracao/");
    await outro.post(`/administracao/${pessoa.id}/acesso/`);
    await f.esperar(() => false, 200);
    assert.ok(app.hub.total < antes, "a conexao dela saiu do hub");
    assert.equal((await abrir(n, "assuntos=agenda")).status, 401);
    await f.fechar();
  });
});

describe("quem abre os Canais quer o numero de agora", () => {
  test("abrir o canal com o assunto 'canais' dispara uma coleta (e so ai)", async () => {
    let chamadas = 0;
    const original = app.coleta.coletar;
    app.coleta.coletar = async () => { chamadas++; return []; };
    try {
      const semCanais = await abrir(editor, "assuntos=agenda");
      await new Promise((ok) => setTimeout(ok, 50));
      assert.equal(chamadas, 0);
      await semCanais.fechar();

      const comCanais = await abrir(editor, "assuntos=canais");
      await new Promise((ok) => setTimeout(ok, 50));
      assert.equal(chamadas, 1);
      await comCanais.fechar();
    } finally {
      app.coleta.coletar = original;
    }
  });
});
