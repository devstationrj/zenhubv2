// As telas do painel, pelo servidor de verdade: o que aparece, o que grava e o
// que NAO pode mais acontecer (cada teste de "regressao" abaixo corresponde a
// um erro achado na analise do painel antigo).

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import * as repo from "../backend/dominio/repositorio.js";
import { hojeNoFuso, inicioDaSemana, somarDias } from "../backend/dominio/tempo.js";
import { SENHA, subir } from "./apoio-web.js";

let app;
let hoje;
let editor;
let leitor;
let admin;
let dono;

const html = (t) => t.replace(/\s+/g, " ");
const ids = async (tabela) => (await app.banco.consultar(`SELECT id FROM ${tabela} ORDER BY id`)).map((l) => l.id);

let equipe;
async function semear(contaDoEditor) {
  const thais = await repo.inserir(app.banco, "responsavel", { nome: "Thais Souza", area: "Design", ativo: true });
  const erick = await repo.inserir(app.banco, "responsavel", { nome: "Erick Lima", area: "Video", ativo: true });
  const projeto = await repo.inserir(app.banco, "projeto", { nome: "Campanha de Natal", status: "andamento", progresso: 40, responsavel: thais, equipe });
  // As demandas moram nos quadros de cada conta: este e o quadro do editor.
  const quadro = await repo.inserir(app.banco, "quadro", { nome: "Quadro do Editor", dono: contaDoEditor });
  const lista = await repo.inserir(app.banco, "lista", { nome: "Fazendo", quadro, posicao: 0 });
  const cartao = await repo.inserir(app.banco, "cartao", {
    titulo: "Carrossel <script>alert(1)</script> de seguro", tipo: "demanda", lista, prioridade: "alta", prazo: hoje,
    posicao: 0, criado_por: contaDoEditor, texto: "Linha um\nLinha <b>dois</b>\n\nOutro paragrafo",
  });
  await repo.inserir(app.banco, "itemagenda", { titulo: "Live de terca", data: hoje, hora: "21:00:00", tipo: "live", canal: "youtube", responsavel: erick });
  await repo.inserir(app.banco, "metrica", { canal: "instagram", periodo: `${hoje.slice(0, 7)}-01`, investimento: 1234.5, alcance: 5000, leads: 50, conversas: 3 });
  await repo.inserir(app.banco, "influenciador", { nome: "Lia Influencer", rede: "instagram", handle: "@lia", status: "ativo", seguidores: 12000 });
  await repo.inserir(app.banco, "perfil", { nome: "Diretor Silva", cargo: "CEO", meta_semanal: 4, posts_semana: 2 });
  await repo.inserir(app.banco, "arquivo", { nome: "Roteiros", tipo: "pasta", projeto, url: "https://drive.google.com/x" });
  return { thais, erick, projeto, quadro, lista, cartao };
}

let base;
before(async () => {
  app = await subir();
  hoje = hojeNoFuso(app.config.fuso);
  // Conexoes e Corporativo nascem escondidas (test/equipes.test.js cobre isso); aqui ficam abertas.
  await liberarAba(app.banco, "perfis", true);
  await liberarAba(app.banco, "conexoes", true);
  const contaDoEditor = await app.criarConta("editor", "Marketing", { pessoa: "Conta do Editor" });
  await app.criarConta("leitor", "Diretoria");
  const contaDoAdmin = await app.criarConta("admin", "Administracao");
  await app.criarConta("dono", null, { superusuario: true, pessoa: "Dono do Painel" });
  // Projeto e arquivo sao de uma equipe (05/11/2026): a equipe de teste tem todo mundo.
  equipe = await app.equipeDeTeste("Marketing", ["editor", "leitor", "admin", "dono"]);
  base = await semear(contaDoEditor);
  // O admin edita o quadro do editor (a trava de edicao precisa de duas pessoas no mesmo cartao).
  await app.banco.inserir("core_quadromembro", { quadro_id: base.quadro, usuario_id: contaDoAdmin, pode_editar: 1 });
  editor = app.navegador();
  await editor.entrar("editor");
  leitor = app.navegador();
  await leitor.entrar("leitor");
  admin = app.navegador();
  await admin.entrar("admin");
  dono = app.navegador();
  await dono.entrar("dono");
});
after(() => app.encerrar());

// ============================================================ o que aparece

describe("as telas mostram os dados", () => {
  test("todas abrem, escapam o que vem do usuario e nao vazam 'undefined'", async () => {
    const paginas = ["/", "/agenda/", "/demandas/", `/demandas/${base.quadro}/`, `/demandas/cartoes/${base.cartao}/`, "/projetos/", "/arquivos/",
      "/arquivos/?tipo=pasta", "/metricas/", "/influenciadores/", "/perfis/", "/equipe/", "/conexoes/"];
    for (const caminho of paginas) {
      const { status, texto } = await editor.get(caminho);
      assert.equal(status, 200, caminho);
      assert.ok(!texto.includes("<script>alert(1)</script>"), `HTML do usuario sem escape em ${caminho}`);
      assert.ok(!/undefined|\[object Object\]|NaN/.test(texto), `valor quebrado em ${caminho}`);
    }
    assert.match((await editor.get(`/demandas/${base.quadro}/`)).texto, /Carrossel &lt;script&gt;alert\(1\)&lt;\/script&gt; de seguro/);
  });

  test("todo link de editar de todas as telas abre", async () => {
    let total = 0;
    for (const caminho of ["/", "/agenda/", `/demandas/${base.quadro}/`, "/projetos/", "/arquivos/", "/metricas/", "/influenciadores/", "/perfis/", "/equipe/"]) {
      const { texto } = await editor.get(caminho);
      for (const [, href] of texto.matchAll(/href="([^"]*\/editar\/[^"]*)"/g)) {
        total++;
        assert.equal((await editor.get(href.replaceAll("&amp;", "&"))).status, 200, href);
      }
    }
    assert.ok(total >= 6, `achou so ${total} links de editar`);
    assert.doesNotMatch((await editor.get("/equipe/")).texto, /href="\/cadastro\/responsavel\/\d+\/editar\//, "Equipe agora mostra o próprio organograma; gestão fica na Administração");
  });

  test("visao geral: numeros, atencao e agenda de hoje", async () => {
    const t = html((await editor.get("/")).texto);
    assert.match(t, /Demandas abertas<\/div><div class="v">1</);
    assert.match(t, /Carrossel/);
    assert.match(t, /Live de terca/);
    assert.match(t, /21:00/);
    assert.match(t, /Campanha de Natal/);
    assert.match(t, /40%/);
  });

  test("datas saem no formato brasileiro e no fuso da empresa", async () => {
    const [ano, mes, dia] = hoje.split("-");
    assert.match((await editor.get(`/demandas/cartoes/${base.cartao}/`)).texto, new RegExp(`${dia}/${mes}/${ano}`));
    // criado_em e UTC no banco; a tela mostra o horario de Sao Paulo (UTC-3)
    await app.banco.executar("UPDATE core_cartao SET criado_em = '2026-03-10 02:30:00.000000' WHERE id = ?", [base.cartao]);
    assert.match((await editor.get(`/demandas/cartoes/${base.cartao}/`)).texto, /Criado em 09\/03\/2026/);
  });

  test("texto longo do briefing vira paragrafos, com o HTML dentro escapado", async () => {
    const { texto } = await editor.get(`/demandas/cartoes/${base.cartao}/`);
    assert.match(texto, /<p>Linha um<br>Linha &lt;b&gt;dois&lt;\/b&gt;<\/p>/);
    assert.match(texto, /<p>Outro paragrafo<\/p>/);
  });

  test("canais: cartao com a origem e o custo por lead, valores em formato brasileiro", async () => {
    const t = html((await editor.get("/metricas/")).texto);
    assert.match(t, /Instagram/);
    assert.match(t, /lançado à mão/);
    assert.match(t, /R\$ 1\.235/); // investimento arredondado, com milhar
    assert.match(t, /Custo por lead<\/dt><dd>R\$ 25</); // 1234,5 / 50
  });
});

// ============================================================ filtros e blocos

describe("blocos", () => {
  test("bloco parcial devolve so o pedaco", async () => {
    const r = await editor.get(`/demandas/${base.quadro}/?parcial=principal`, { cabecalhos: { "x-requested-with": "fetch" } });
    assert.equal(r.status, 200);
    assert.ok(!r.texto.includes("<html") && !r.texto.includes('class="quadro-topo"'), "so o bloco");
    assert.match(r.texto, /Carrossel/);
    assert.ok(!r.texto.includes("Live de terca"));
    assert.equal((await editor.get(`/demandas/${base.quadro}/?parcial=inexistente`)).status, 404);
  });

  // REGRESSAO: no painel antigo o link "Editar" do cartao, depois da primeira
  // atualizacao de fundo, apontava para /vivo/canais/ (o pedaco de HTML cru).
  test("REGRESSAO: o next dos links de editar nunca leva o ?parcial=", async () => {
    // (o quadro de demandas e a agenda nao tem mais link de editar no cartao: e no detalhe)
    for (const caminho of ["/projetos/", "/arquivos/", "/influenciadores/"]) {
      const { texto } = await editor.get(`${caminho}${caminho.includes("?") ? "&" : "?"}parcial=principal`);
      const nexts = [...texto.matchAll(/[?&]next=([^"&]+)/g)].map((m) => decodeURIComponent(m[1]));
      assert.ok(nexts.length > 0, `sem links de editar em ${caminho}`);
      for (const n of nexts) assert.ok(!n.includes("parcial"), `${caminho}: next=${n}`);
      assert.ok(nexts.every((n) => n.startsWith(caminho.split("?")[0])), `${caminho}: ${nexts}`);
    }
  });
});

// ============================================================ agenda e visao

describe("agenda", () => {
  test("mostra a semana, navega, e o + adicionar leva o dia", async () => {
    const t = (await editor.get("/agenda/")).texto;
    assert.match(t, /Live de terca/);
    assert.match(t, new RegExp(`/agenda/nova/\\?data=${hoje}&amp;next=`));
    assert.match(t, /Hoje/);

    const proxima = (await editor.get("/agenda/?semana=1")).texto;
    assert.ok(!proxima.includes("Live de terca"));
  });

  // REGRESSAO: ?semana=99999999999 derrubava a pagina com um erro 500.
  test("REGRESSAO: ?semana estranho nao derruba a tela", async () => {
    for (const semana of ["99999999999", "-99999999999", "abc", "1e9", "", "%00", "1.5", "9999", "-521"]) {
      const r = await editor.get(`/agenda/?semana=${semana}`);
      assert.equal(r.status, 200, semana);
      assert.match(r.texto, /Live de terca/, `${semana} cai na semana atual`);
    }
    assert.equal((await editor.get("/agenda/?semana=520")).status, 200);
  });

  test("novo item ja vem com a data do dia clicado, e ignora data invalida", async () => {
    const t = (await editor.get(`/agenda/nova/?data=${somarDias(hoje, 2)}`)).texto;
    assert.match(t, new RegExp(`name="data" id="id_data" value="${somarDias(hoje, 2)}"`));
    assert.ok(!(await editor.get("/agenda/nova/?data=lixo")).texto.includes('value="lixo"'));
  });

  // REGRESSAO: "Publicacoes na semana" contava tambem as semanas seguintes.
  test("REGRESSAO: publicacoes da semana nao incluem as das semanas futuras", async () => {
    const inicio = inicioDaSemana(hoje);
    const criados = [];
    for (const dia of [inicio, somarDias(inicio, 6), somarDias(inicio, 21), somarDias(inicio, 70), somarDias(inicio, -7)]) {
      criados.push(await repo.inserir(app.banco, "itemagenda", { titulo: `Post ${dia}`, data: dia, tipo: "publicacao" }));
    }
    const t = html((await editor.get("/")).texto);
    assert.match(t, /Publicações na semana<\/div><div class="v">2</, "so o primeiro e o ultimo dia desta semana");
    for (const id of criados) await app.banco.executar("DELETE FROM core_itemagenda WHERE id = ?", [id]);
  });

  // REGRESSAO: a ordem era alfabetica. (Nos quadros, a ordem e a que o time
  // deixou arrastando — ver quadros.test.js.)
  test("REGRESSAO: projeto ordena por andamento, nao pelo texto", async () => {
    const ps = [];
    for (const s of ["concluido", "pausado", "planejamento"]) ps.push(await repo.inserir(app.banco, "projeto", { nome: `Proj ${s}`, status: s, equipe }));
    const lista = [...(await editor.get("/projetos/")).texto.matchAll(/<h3><a[^>]*>(Campanha de Natal|Proj \w+)<\/a><\/h3>/g)].map((m) => m[1]);
    assert.deepEqual(lista, ["Campanha de Natal", "Proj planejamento", "Proj pausado", "Proj concluido"]);
    for (const id of ps) await app.banco.executar("DELETE FROM core_projeto WHERE id = ?", [id]);
  });
});

// ============================================================ ids estranhos

describe("enderecos", () => {
  test("ids que nao existem ou nao sao numero dao 404 (nunca 500)", async () => {
    for (const caminho of ["/demandas/999999/", "/demandas/abc/", "/demandas/0/", "/demandas/-1/", "/demandas/99999999999999/",
      "/demandas/999999/editar/", "/demandas/cartoes/999999/", "/demandas/cartoes/abc/editar/", "/demandas/listas/999999/editar/",
      "/agenda/999999/editar/", "/cadastro/projeto/999999/editar/", "/cadastro/inventado/novo/", "/cadastro/projeto/abc/excluir/"]) {
      assert.equal((await editor.get(caminho)).status, 404, caminho);
    }
  });
});

// ============================================================ trava de edicao

describe("trava de edicao: ninguem grava por cima de ninguem", () => {
  let id;
  before(async () => {
    id = await repo.inserir(app.banco, "cartao", { titulo: "Peca compartilhada", tipo: "demanda", lista: base.lista, posicao: 1, texto: "original" });
  });

  const versaoDoFormulario = (t) => /name="versao" value="([^"]+)"/.exec(t)?.[1];
  const campos = (extra) => ({ titulo: "Peca compartilhada", lista: String(base.lista), prioridade: "media", prazo: "", texto: "original", ...extra });

  test("se outra pessoa gravou no meio, nada e sobrescrito e a tela mostra o que foi digitado", async () => {
    const a = app.navegador();
    const b = app.navegador();
    await a.entrar("editor");
    await b.entrar("admin");

    const abertoPorA = (await a.get(`/demandas/cartoes/${id}/editar/`)).texto;
    const versaoDeA = versaoDoFormulario(abertoPorA);
    const abertoPorB = (await b.get(`/demandas/cartoes/${id}/editar/`)).texto;

    assert.equal((await b.post(`/demandas/cartoes/${id}/editar/`, campos({ versao: versaoDoFormulario(abertoPorB), texto: "mudanca do B" }))).status, 302);

    const recusado = await a.post(`/demandas/cartoes/${id}/editar/`, campos({ versao: versaoDeA, texto: "mudanca do A" }));
    assert.equal(recusado.status, 200);
    assert.match(recusado.texto, /Não salvei\./);
    assert.match(recusado.texto, />mudanca do A</, "o que A digitou continua na tela");
    assert.equal((await app.banco.um("SELECT texto FROM core_cartao WHERE id = ?", [id])).texto, "mudanca do B");

    // com a versao nova (a que a tela devolveu), salvar de novo vale
    const novaVersao = versaoDoFormulario(recusado.texto);
    assert.notEqual(novaVersao, versaoDeA);
    assert.equal((await a.post(`/demandas/cartoes/${id}/editar/`, campos({ versao: novaVersao, texto: "mudanca do A" }))).status, 302);
    assert.equal((await app.banco.um("SELECT texto FROM core_cartao WHERE id = ?", [id])).texto, "mudanca do A");
  });

  // REGRESSAO: conferir e depois gravar (dois passos) deixava passar duas
  // gravacoes simultaneas.
  test("REGRESSAO: duas gravacoes ao mesmo tempo com a mesma versao — so uma passa", async () => {
    const a = app.navegador();
    const b = app.navegador();
    await a.entrar("editor");
    await b.entrar("admin");
    const versao = versaoDoFormulario((await a.get(`/demandas/cartoes/${id}/editar/`)).texto);
    await b.get(`/demandas/cartoes/${id}/editar/`);

    const [ra, rb] = await Promise.all([
      a.post(`/demandas/cartoes/${id}/editar/`, campos({ versao, texto: "corrida A" })),
      b.post(`/demandas/cartoes/${id}/editar/`, campos({ versao, texto: "corrida B" })),
    ]);
    assert.deepEqual([ra.status, rb.status].sort(), [200, 302], "uma grava (302), a outra e recusada (200)");
  });

  test("formulario sem versao (tela antiga, robo) passa direto", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    await n.get(`/demandas/cartoes/${id}/editar/`);
    assert.equal((await n.post(`/demandas/cartoes/${id}/editar/`, campos({ texto: "sem versao" }))).status, 302);
  });

  test("o cadastro apagado enquanto se edita da 404, nao erro", async () => {
    const outro = await repo.inserir(app.banco, "cartao", { titulo: "Vai sumir", tipo: "demanda", lista: base.lista, posicao: 2 });
    const n = app.navegador();
    await n.entrar("editor");
    const versao = versaoDoFormulario((await n.get(`/demandas/cartoes/${outro}/editar/`)).texto);
    await app.banco.executar("DELETE FROM core_cartao WHERE id = ?", [outro]);
    const r = await n.post(`/demandas/cartoes/${outro}/editar/`, campos({ versao, titulo: "Vai sumir" }));
    assert.equal(r.status, 404);
  });
});

// ============================================================ cadastros

describe("cadastros genericos", () => {
  test("numeros: vazio, negativo, texto e passando do limite dao erro claro", async () => {
    await editor.get("/cadastro/perfil/novo/");
    const r = await editor.post("/cadastro/perfil/novo/", { nome: "Numeros", meta_semanal: "abc", posts_semana: "99999999" });
    const t = html(r.texto);
    assert.match(t, /Informe um número inteiro\./);
    assert.match(t, /menor ou igual a 32767/);
    const neg = html((await editor.post("/cadastro/perfil/novo/", { nome: "Numeros", meta_semanal: "-5", posts_semana: "0" })).texto);
    assert.match(neg, /maior ou igual a 0/);
  });

  test("projeto: progresso passa de 100? recusa. URL com javascript:? recusa", async () => {
    await editor.get("/cadastro/projeto/novo/");
    const r = await editor.post("/cadastro/projeto/novo/", { nome: "P", status: "andamento", progresso: "150", pasta: "javascript:alert(1)", equipe: String(equipe) });
    assert.match(html(r.texto), /menor ou igual a 100/);
    assert.match(html(r.texto), /Informe uma URL válida\./);
    assert.equal((await ids("core_projeto")).length, 1);
  });

  test("nome repetido de pessoa da equipe e recusado (unico)", async () => {
    await admin.get("/cadastro/responsavel/novo/");
    const r = await admin.post("/cadastro/responsavel/novo/", { nome: "Thais Souza", area: "", ativo: "on" });
    assert.match(r.texto, /Já existe uma pessoa na equipe com este nome\./);
  });

  test("editar mantem a pessoa desativada na lista de escolha do projeto que ja e dela", async () => {
    const velha = await repo.inserir(app.banco, "responsavel", { nome: "Saiu da Empresa", ativo: false });
    const p = await repo.inserir(app.banco, "projeto", { nome: "Herdado", status: "andamento", responsavel: velha, equipe });
    const t = (await editor.get(`/cadastro/projeto/${p}/editar/`)).texto;
    assert.match(t, new RegExp(`<option value="${velha}" selected>Saiu da Empresa</option>`), "sem isso, salvar apagaria o responsavel em silencio");
    const novo = (await editor.get("/cadastro/projeto/novo/")).texto;
    assert.ok(!novo.includes("Saiu da Empresa"), "mas nao aparece para um projeto novo");
    await app.banco.executar("DELETE FROM core_projeto WHERE id = ?", [p]);
  });

  test("apagar uma pessoa limpa as referencias a ela; apagar projeto tambem", async () => {
    const p = await repo.inserir(app.banco, "responsavel", { nome: "Temporaria", ativo: true });
    const proj = await repo.inserir(app.banco, "projeto", { nome: "Temporario", status: "andamento", responsavel: p, equipe });
    const item = await repo.inserir(app.banco, "itemagenda", { titulo: "Ligado", data: hoje, responsavel: p });
    const a = await repo.inserir(app.banco, "arquivo", { nome: "Ligado", projeto: proj });

    await admin.get(`/cadastro/responsavel/${p}/excluir/`);
    assert.equal((await admin.post(`/cadastro/responsavel/${p}/excluir/`)).status, 302);
    assert.equal((await app.banco.um("SELECT responsavel_id FROM core_itemagenda WHERE id = ?", [item])).responsavel_id, null);
    assert.equal((await app.banco.um("SELECT responsavel_id FROM core_projeto WHERE id = ?", [proj])).responsavel_id, null);

    await editor.post(`/cadastro/projeto/${proj}/excluir/`);
    assert.equal((await app.banco.um("SELECT projeto_id FROM core_arquivo WHERE id = ?", [a])).projeto_id, null);
  });

  // REGRESSAO: o formulario de pessoa deixava qualquer editor ligar uma conta de acesso.
  test("REGRESSAO: editor nao ve nem consegue ligar conta de acesso a uma pessoa", async () => {
    const pessoa = await repo.inserir(app.banco, "responsavel", { nome: "Sem Conta", ativo: true });
    assert.ok(!(await editor.get(`/cadastro/responsavel/${pessoa}/editar/`)).texto.includes('name="usuario"'));

    const contaAlheia = (await app.banco.um("SELECT id FROM auth_user WHERE username = 'leitor'")).id;
    await editor.post(`/cadastro/responsavel/${pessoa}/editar/`, { nome: "Sem Conta", area: "", ativo: "on", usuario: String(contaAlheia) });
    assert.equal((await app.banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [pessoa])).usuario_id, null);

    assert.doesNotMatch((await admin.get(`/cadastro/responsavel/${pessoa}/editar/`)).texto, /name="usuario"/);
  });

  test("REGRESSAO: ?next= de outro site ou javascript: nao vira link nem redirecionamento", async () => {
    for (const next of ["javascript:alert(document.cookie)", "//site-do-mal.com/x", "https://site-do-mal.com", "/\\evil.com"]) {
      const t = (await editor.get(`/demandas/cartoes/novo/?next=${encodeURIComponent(next)}`)).texto;
      const cancelar = /<a class="btn" href="([^"]*)">Cancelar/.exec(t)?.[1];
      assert.equal(cancelar, "/demandas/", next);
      assert.ok(!t.includes("javascript:alert"), next);
      assert.match(t, /name="next" value=""/);
    }
  });

  test("depois de salvar volta para onde a pessoa estava, se for deste site", async () => {
    await editor.get("/demandas/cartoes/novo/?next=%2Fagenda%2F");
    const lista = String(base.lista);
    const r = await editor.post("/demandas/cartoes/novo/", { titulo: "Volta pra agenda", lista, prioridade: "media", next: "/agenda/" });
    assert.equal(r.local, "/agenda/");
    const de_fora = await editor.post("/demandas/cartoes/novo/", { titulo: "Nao volta", lista, prioridade: "media", next: "https://site-do-mal.com" });
    assert.equal(de_fora.local, `/demandas/${base.quadro}/`, "sem destino valido, volta ao quadro");
    await app.banco.executar("DELETE FROM core_cartao WHERE titulo IN ('Volta pra agenda', 'Nao volta')");
  });

  // REGRESSAO: ?quem=² (e parecidos) derrubava o quadro com um erro 500. (O
  // quadro novo nao tem filtro, mas parametro estranho continua nao derrubando.)
  test("REGRESSAO: parametros estranhos nunca dao erro 500", async () => {
    for (const q of ["?quem=%C2%B2", "?quem=99999999999999999999", "?quem=-1", "?quem=%00", "?canal=%00", "?q=%25%25%25", "?q=" + "a".repeat(5000)]) {
      assert.equal((await editor.get(`/demandas/${q}`)).status, 200, q);
      assert.equal((await editor.get(`/demandas/${base.quadro}/${q}`)).status, 200, q);
    }
    for (const c of ["/metricas/?fonte=%00", "/agenda/?semana=%00", "/?x=%00"]) {
      assert.equal((await editor.get(c)).status, 200, c);
    }
  });

  test("pagina inexistente: 404 amigavel para quem entrou, texto simples para visitante", async () => {
    const logado = await editor.get("/nao-existe/");
    assert.equal(logado.status, 404);
    assert.match(logado.texto, /Esta página não existe/);
    const visitante = await app.navegador().get("/nao-existe/");
    assert.equal(visitante.status, 404);
    assert.equal(visitante.texto, "Não encontrado.", "nao entrega nada sobre o painel a quem nao entrou");
  });
});

// ============================================================ projetos e arquivos (22/10/2026)

describe("projetos com cara propria e a aba Arquivos", () => {
  test("o cartao do projeto leva cor, borda e fonte; a capa entra pelo formulario e sai na exclusao", async () => {
    await editor.get("/cadastro/projeto/novo/");
    const r = await editor.postArquivo("/cadastro/projeto/novo/", {
      nome: "Projeto Colorido", status: "andamento", progresso: "20", cor: "rosa", borda: "grossa", fonte: "serifa", descricao: "", equipe: String(equipe),
    }, null);
    assert.equal(r.status, 302, r.texto);
    const t = (await editor.get("/projetos/")).texto;
    assert.match(t, /class="proj cor-rosa borda-grossa fonte-serifa/);
    assert.match(t, /proj-capa-vazia/);
    const invalida = await editor.post("/cadastro/projeto/novo/", { nome: "P", status: "andamento", progresso: "0", cor: "dourado", borda: "fina", fonte: "padrao", equipe: String(equipe) });
    assert.match(invalida.texto, /Faça uma escolha válida/);
    const p = await app.banco.um("SELECT id FROM core_projeto WHERE nome = ?", ["Projeto Colorido"]);
    await app.banco.executar("DELETE FROM core_projeto WHERE id = ?", [p.id]);
  });

  test("arquivos: aba propria, agrupados por projeto, com filtro por tipo e link de editar que volta para la", async () => {
    const t = html((await editor.get("/arquivos/")).texto);
    assert.match(t, /Campanha de Natal <small>1<\/small>/);
    assert.match(t, /class="arquivo-card tipo-pasta/);
    assert.match(t, /\/cadastro\/arquivo\/\d+\/editar\/\?next=%2Farquivos%2F/);
    assert.match(html((await editor.get("/arquivos/?tipo=video")).texto), /Nenhum arquivo cadastrado deste tipo ainda/);
    assert.equal((await editor.get("/arquivos/?tipo=lixo")).status, 200);
    // Salvar um arquivo volta para a aba Arquivos, nao para Projetos.
    await editor.get("/cadastro/arquivo/novo/");
    const r = await editor.post("/cadastro/arquivo/novo/", { nome: "Planilha de midia", tipo: "planilha", url: "https://docs.google.com/x", equipe: String(equipe) });
    assert.equal(r.local, "/arquivos/");
    const depois = html((await editor.get("/arquivos/")).texto);
    assert.match(depois, /Sem projeto <small>\d+<\/small>/);
    assert.match(depois, /Planilha de midia/);
  });
});
