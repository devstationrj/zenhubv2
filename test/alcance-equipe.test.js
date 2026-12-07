// Cada equipe so ve o que e dela (04/11/2026): projetos, arquivos (e os trabalhos dos
// projetos) com equipe dona; as fontes das Metricas por equipe; a hierarquia das
// equipes no organograma; e a paleta de cores personalizada.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { subir } from "./apoio-web.js";
import { arvoreDeEquipes, listarEquipes, moverEquipe, salvarEquipe } from "../backend/dominio/equipes.js";
import { fontesDaConta, salvarAbasDaEquipe, acessosDaEquipe } from "../backend/dominio/configuracao.js";
import * as repositorio from "../backend/dominio/repositorio.js";
import { liberarAba } from "../backend/dominio/configuracao.js";

/** Um usuario como o painel o monta, para as funcoes de dominio. */
const contaDe = async (username) => ({ ...(await app.banco.um("SELECT id, is_superuser FROM auth_user WHERE username = ?", [username])), grupos: [] });

let app;
let admin;
let ana; // Marketing
let bia; // Financeiro
let dora; // Diretoria, sem equipe
let marketing;
let financeiro;
let projetoMkt;
let projetoFin;
let projetoTodos;
const FETCH = { cabecalhos: { "x-requested-with": "fetch" } };

before(async () => {
  app = await subir({ equipeAutomatica: false });
  await liberarAba(app.banco, "chat", true);
  await app.criarConta("admin", "Administracao", { pessoa: "Admin", superusuario: true });
  await app.criarConta("ana", "Marketing", { pessoa: "Ana" });
  await app.criarConta("bia", "Marketing", { pessoa: "Bia" });
  await app.criarConta("dora", "Diretoria", { pessoa: "Dora" });
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  marketing = (await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", membros: [await pessoa("Ana")], lider: null })).id;
  financeiro = (await salvarEquipe(app.banco, { nome: "Financeiro", cor: "verde", membros: [await pessoa("Bia")], lider: null })).id;
  const projeto = (nome, equipe) => repositorio.inserir(app.banco, "projeto", { nome, status: "andamento", equipe, cor: "azul", borda: "fina", fonte: "padrao", progresso: 0 });
  projetoMkt = await projeto("Campanha de verão", marketing);
  projetoFin = await projeto("Fechamento fiscal", financeiro);
  projetoTodos = await projeto("Projeto sem dona", null);
  await repositorio.inserir(app.banco, "arquivo", { nome: "Planilha do fiscal", tipo: "planilha", projeto: projetoFin, equipe: null, url: "", observacoes: "" });
  await repositorio.inserir(app.banco, "arquivo", { nome: "Roteiro do verão", tipo: "roteiro", projeto: projetoMkt, equipe: null, url: "", observacoes: "" });
  await repositorio.inserir(app.banco, "arquivo", { nome: "Contrato do financeiro", tipo: "contrato", projeto: null, equipe: financeiro, url: "", observacoes: "" });
  await repositorio.inserir(app.banco, "arquivo", { nome: "Manual da empresa", tipo: "pasta", projeto: null, equipe: null, url: "", observacoes: "" });
  admin = app.navegador(); await admin.entrar("admin");
  ana = app.navegador(); await ana.entrar("ana");
  bia = app.navegador(); await bia.entrar("bia");
  dora = app.navegador(); await dora.entrar("dora");
});
after(() => app.encerrar());

describe("projetos e arquivos por equipe", () => {
  test("a lista de projetos mostra so os da minha equipe; sem equipe, so quem administra ve", async () => {
    const t = (await ana.get("/projetos/")).texto;
    assert.ok(t.includes("Campanha de verão"));
    assert.ok(!t.includes("Fechamento fiscal") && !t.includes("Projeto sem dona"));
    const b = (await bia.get("/projetos/")).texto;
    assert.ok(b.includes("Fechamento fiscal") && !b.includes("Campanha de verão") && !b.includes("Projeto sem dona"));
    const a = (await admin.get("/projetos/")).texto;
    assert.ok(a.includes("Fechamento fiscal") && a.includes("Campanha de verão") && a.includes("Projeto sem dona"), "quem administra ve tudo");
    assert.ok(a.includes("Sem equipe · só a Administração vê"), "o cartao diz que ainda nao tem dona");
  });

  test("quem nao esta em equipe nenhuma nao ve projeto nenhum", async () => {
    const t = (await dora.get("/projetos/")).texto;
    assert.ok(!t.includes("Projeto sem dona") && !t.includes("Campanha de verão") && !t.includes("Fechamento fiscal"));
  });

  test("o projeto de outro setor da 404: esteira, pauta, etapas, formulario de editar e de excluir", async () => {
    for (const caminho of [`/projetos/${projetoFin}/`, `/projetos/${projetoFin}/pauta/`, `/projetos/${projetoFin}/fluxo/`, `/cadastro/projeto/${projetoFin}/editar/`, `/cadastro/projeto/${projetoFin}/excluir/`]) {
      assert.equal((await ana.get(caminho)).status, 404, caminho);
    }
    assert.equal((await ana.get(`/projetos/${projetoMkt}/`)).status, 200);
    assert.equal((await ana.get(`/projetos/${projetoTodos}/`)).status, 404, "sem equipe: so a Administracao");
    assert.equal((await admin.get(`/projetos/${projetoFin}/`)).status, 200);
    assert.equal((await admin.get(`/projetos/${projetoTodos}/`)).status, 200);
  });

  test("os trabalhos seguem o projeto: detalhe 404, fora do seletor do chat e da Visao geral", async () => {
    const etapa = await app.banco.um("SELECT id FROM core_etapa WHERE projeto_id = ? ORDER BY posicao LIMIT 1", [projetoFin]);
    const trabalho = await app.banco.inserir("core_trabalho", { titulo: "Conferir notas fiscais", tipo: "post", prazo: null, prioridade: "media", urgente: 0, aprovacao: "", equipe_id: null, responsavel_id: null, projeto_id: projetoFin, etapa_id: etapa.id, posicao: 0, criado_por_id: null, descricao: "", criado_em: "2026-01-01 00:00:00.000000", atualizado_em: "2026-01-01 00:00:00.000000" });
    assert.equal((await ana.get(`/esteira/${trabalho}/`)).status, 404);
    assert.equal((await bia.get(`/esteira/${trabalho}/`)).status, 200);
    const seletor = JSON.parse((await ana.get("/chat/compartilhaveis/?q=notas")).texto);
    assert.equal(seletor.trabalhos.length, 0);
    const seletorBia = JSON.parse((await bia.get("/chat/compartilhaveis/?q=notas")).texto);
    assert.equal(seletorBia.trabalhos.length, 1);
    assert.ok(!(await ana.get("/")).texto.includes("Conferir notas fiscais"));
    assert.ok(!(await ana.get("/")).texto.includes("Fechamento fiscal"));
  });

  test("arquivos: os do projeto seguem o projeto; sem projeto, vale a equipe do arquivo; sem nada, so a Administracao", async () => {
    const t = (await ana.get("/arquivos/")).texto;
    assert.ok(t.includes("Roteiro do verão") && !t.includes("Manual da empresa"));
    assert.ok(!t.includes("Planilha do fiscal") && !t.includes("Contrato do financeiro"));
    const b = (await bia.get("/arquivos/")).texto;
    assert.ok(b.includes("Planilha do fiscal") && b.includes("Contrato do financeiro") && !b.includes("Manual da empresa") && !b.includes("Roteiro do verão"));
    assert.ok((await admin.get("/arquivos/")).texto.includes("Manual da empresa"));
    const contrato = await app.banco.um("SELECT id FROM core_arquivo WHERE nome = 'Contrato do financeiro'");
    assert.equal((await ana.get(`/cadastro/arquivo/${contrato.id}/editar/`)).status, 404);
    assert.equal((await bia.get(`/cadastro/arquivo/${contrato.id}/editar/`)).status, 200);
    // O filtro por tipo tambem so conta o que a conta ve.
    assert.ok(!(await ana.get("/arquivos/?tipo=contrato")).texto.includes("Contrato do financeiro"));
  });

  test("quem esta numa equipe precisa escolher a equipe dona ao criar; o formulario so oferece as dela", async () => {
    const f = (await ana.get("/cadastro/projeto/novo/")).texto;
    const selectEquipe = f.split('name="equipe"')[1].split("</select>")[0];
    assert.ok(selectEquipe.includes(`<option value="${marketing}"`) && !selectEquipe.includes(`<option value="${financeiro}"`));
    const sem = await ana.post("/cadastro/projeto/novo/", { nome: "Sem dona", status: "andamento", progresso: "0", cor: "azul", borda: "fina", fonte: "padrao", equipe: "" });
    assert.equal(sem.status, 200);
    assert.ok(sem.texto.includes("Escolha a equipe dona do projeto."));
    const alheia = await ana.post("/cadastro/projeto/novo/", { nome: "Da outra", status: "andamento", progresso: "0", cor: "azul", borda: "fina", fonte: "padrao", equipe: String(financeiro) });
    assert.equal(alheia.status, 200, "equipe fora da lista nao passa");
    const ok = await ana.post("/cadastro/projeto/novo/", { nome: "Lançamento", status: "andamento", progresso: "0", cor: "azul", borda: "fina", fonte: "padrao", equipe: String(marketing) });
    assert.equal(ok.status, 302);
    assert.equal((await app.banco.um("SELECT equipe_id FROM core_projeto WHERE nome = 'Lançamento'")).equipe_id, marketing);
    // Nem quem administra deixa sem equipe.
    await admin.get("/cadastro/projeto/novo/");
    const geral = await admin.post("/cadastro/projeto/novo/", { nome: "Geral", status: "andamento", progresso: "0", cor: "azul", borda: "fina", fonte: "padrao", equipe: "" });
    assert.equal(geral.status, 200);
    assert.ok(geral.texto.includes("Escolha a equipe dona do projeto."));
  });

  test("o campo projeto do arquivo so lista os projetos que a conta ve", async () => {
    const f = (await ana.get("/cadastro/arquivo/novo/")).texto;
    assert.ok(f.includes("Campanha de verão") && !f.includes("Fechamento fiscal"));
  });

  test("o arquivo de verdade: anexa pelo formulario, baixa so quem ve, troca, remove e sai com o registro", async () => {
    const { existsSync } = await import("node:fs");
    const path = await import("node:path");
    const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(300, 1)]);
    const enviar = async (quem, caminho, campos, arquivo, nome) => {
      await quem.get(caminho);
      const form = new FormData();
      form.set("_csrf", quem.csrf);
      for (const [k, v] of Object.entries(campos)) form.set(k, v);
      if (arquivo) form.set("arquivo", new Blob([arquivo]), nome);
      return quem.pedir(caminho, { metodo: "POST", corpo: form });
    };
    const campos = { nome: "Relatório de verão", tipo: "relatorio", projeto: "", equipe: String(marketing), url: "", observacoes: "" };
    const r = await enviar(ana, "/cadastro/arquivo/novo/", campos, pdf, "relatório final.pdf");
    assert.equal(r.status, 302, r.texto.slice(0, 300));
    const a = await app.banco.um("SELECT * FROM core_arquivo WHERE nome = 'Relatório de verão'");
    assert.match(a.arquivo, /^arquivos\/docs\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/);
    assert.equal(a.arquivo_nome, "relatório final.pdf");
    assert.equal(a.arquivo_tamanho, pdf.length);
    const lista = (await ana.get("/arquivos/")).texto;
    assert.ok(lista.includes(`/arquivos/${a.id}/baixar/`) && lista.includes("Baixar"));
    // Baixar: quem ve, com o nome original; quem nao ve, 404.
    const baixa = await ana.get(`/arquivos/${a.id}/baixar/`);
    assert.equal(baixa.status, 200);
    assert.match(baixa.cabecalhos.get("content-disposition"), /attachment/);
    assert.ok(baixa.texto.startsWith("%PDF-1.4"));
    assert.equal((await bia.get(`/arquivos/${a.id}/baixar/`)).status, 404);
    assert.equal((await dora.get(`/arquivos/${a.id}/baixar/`)).status, 404);
    // Tipo que nao entra (um .exe) e recusado; o registro nao e criado.
    const ruim = await enviar(ana, "/cadastro/arquivo/novo/", { ...campos, nome: "Programa" }, Buffer.from("MZ..."), "instalador.exe");
    assert.equal(ruim.status, 200);
    assert.ok(ruim.texto.includes("Esse tipo de arquivo não entra"));
    assert.ok(!(await app.banco.um("SELECT id FROM core_arquivo WHERE nome = 'Programa'")));
    // Trocar: o anterior sai do disco; remover: o campo esvazia.
    const antes = path.join(app.config.pastaMidia, a.arquivo);
    assert.ok(existsSync(antes));
    const xlsx = Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(100, 2)]);
    assert.equal((await enviar(ana, `/cadastro/arquivo/${a.id}/editar/`, { ...campos, versao: a.atualizado_em }, xlsx, "planilha.xlsx")).status, 302);
    const depois = await app.banco.um("SELECT * FROM core_arquivo WHERE id = ?", [a.id]);
    assert.match(depois.arquivo, /\.xlsx$/);
    assert.ok(!existsSync(antes), "o anterior sai do disco");
    assert.equal((await enviar(ana, `/cadastro/arquivo/${a.id}/editar/`, { ...campos, versao: depois.atualizado_em, "arquivo-limpar": "on" }, null)).status, 302);
    const limpo = await app.banco.um("SELECT * FROM core_arquivo WHERE id = ?", [a.id]);
    assert.equal(limpo.arquivo, "");
    assert.equal(limpo.arquivo_tamanho, 0);
    assert.ok(!existsSync(path.join(app.config.pastaMidia, depois.arquivo)));
    assert.equal((await ana.get(`/arquivos/${a.id}/baixar/`)).status, 404);
    // Excluir o registro leva o anexo junto.
    assert.equal((await enviar(ana, `/cadastro/arquivo/${a.id}/editar/`, { ...campos, versao: limpo.atualizado_em }, pdf, "de-novo.pdf")).status, 302);
    const comAnexo = await app.banco.um("SELECT arquivo FROM core_arquivo WHERE id = ?", [a.id]);
    await ana.get(`/cadastro/arquivo/${a.id}/excluir/`);
    assert.equal((await ana.post(`/cadastro/arquivo/${a.id}/excluir/`)).status, 302);
    assert.ok(!existsSync(path.join(app.config.pastaMidia, comAnexo.arquivo)));
  });
});

describe("fontes das Metricas por equipe", () => {
  test("sem personalizacao todo mundo ve todas; a Administracao escolhe por equipe e a conta ve a uniao", async () => {
    const todas = await fontesDaConta(app.banco, await contaDe("ana"));
    assert.ok(todas.has("rd_crm") && todas.has("youtube"), "sem personalizacao, todas");
    const { versao } = await acessosDaEquipe(app.banco, marketing);
    const abas = (await acessosDaEquipe(app.banco, marketing)).abas.filter((a) => a.liberada).map((a) => a.aba);
    assert.deepEqual(await salvarAbasDaEquipe(app.banco, marketing, abas, versao, false, ["youtube", "trafego"]), { ok: true });
    const vistas = await fontesDaConta(app.banco, await contaDe("ana"));
    assert.deepEqual([...vistas].sort(), ["trafego", "youtube"]);
    // A tela de Metricas: sem o RD Station e sem o Google Ads no seletor; o YouTube fica.
    const t = (await ana.get("/metricas/")).texto;
    assert.ok(!t.includes("rd_crm") && !t.includes("RD Station CRM"), "o CRM some inteiro");
    assert.ok(!t.includes('data-fonte="google_ads"'), "o Google Ads some");
    assert.ok(t.includes('data-fonte="youtube"'), "o YouTube fica");
    // Quem administra continua vendo tudo.
    const a = (await admin.get("/metricas/")).texto;
    assert.ok(a.includes('data-fonte="google_ads"') && a.includes("RD Station"));
    // Fonte invalida nao entra.
    assert.deepEqual(await salvarAbasDaEquipe(app.banco, marketing, abas, (await acessosDaEquipe(app.banco, marketing)).versao, false, ["nao_existe"]), { invalido: true });
  });

  test("a tela Abas por equipe mostra as fontes e salva pelo formulario", async () => {
    const f = (await admin.get(`/administracao/equipes/${financeiro}/abas/`)).texto;
    assert.ok(f.includes('name="fontes"') && f.includes("RD Station Comercial"));
    const versao = /name="versao" value="([^"]+)"/.exec(f)[1];
    const abas = [...f.matchAll(/name="abas" value="([^"]+)" checked/g)].map((m) => m[1]);
    const r = await admin.post(`/administracao/equipes/${financeiro}/abas/`, { versao, acao: "salvar", abas, fontes_enviadas: "1", fontes: ["rd_crm"] });
    assert.equal(r.status, 303);
    assert.deepEqual([...await fontesDaConta(app.banco, await contaDe("bia"))], ["rd_crm"]);
    // Restaurar o padrao apaga a personalizacao das fontes tambem.
    const f2 = (await admin.get(`/administracao/equipes/${financeiro}/abas/`)).texto;
    await admin.post(`/administracao/equipes/${financeiro}/abas/`, { versao: /name="versao" value="([^"]+)"/.exec(f2)[1], acao: "restaurar", abas, fontes_enviadas: "1" });
    assert.ok((await fontesDaConta(app.banco, await contaDe("bia"))).has("youtube"));
  });
});

describe("hierarquia das equipes", () => {
  test("mover uma equipe para dentro de outra, antes e depois; nunca para dentro de si mesma", async () => {
    const cac = (await salvarEquipe(app.banco, { nome: "CAC", cor: "roxo", membros: [], lider: null })).id;
    await admin.get("/equipe/?ver=empresa");
    assert.equal((await admin.post("/equipe/mover-equipe/", { equipe: cac, alvo: financeiro, modo: "dentro" }, FETCH)).status, 204);
    let arvore = arvoreDeEquipes(await listarEquipes(app.banco));
    const fin = arvore.find((e) => e.id === financeiro);
    assert.deepEqual(fin.filhas.map((e) => e.nome), ["CAC"]);
    assert.ok(!arvore.some((e) => e.id === cac), "saiu do primeiro nivel");
    // A tela mostra a filha dentro do galho do Financeiro.
    const t = (await bia.get("/equipe/?ver=empresa")).texto;
    assert.ok(t.includes(`data-org-nome="CAC" data-org-pai="${financeiro}"`), "a filha leva a equipe de cima");
    assert.ok(t.includes("dentro de Financeiro"));
    // Financeiro nao pode entrar no CAC (seria um ciclo).
    const r = await admin.post("/equipe/mover-equipe/", { equipe: financeiro, alvo: cac, modo: "dentro" }, FETCH);
    assert.equal(r.status, 409);
    // Antes do Marketing, no primeiro nivel (a ordem inicial e por nome: Financeiro, Marketing).
    assert.equal((await admin.post("/equipe/mover-equipe/", { equipe: cac, alvo: marketing, modo: "antes" }, FETCH)).status, 204);
    arvore = arvoreDeEquipes(await listarEquipes(app.banco));
    assert.deepEqual(arvore.map((e) => e.nome), ["Financeiro", "CAC", "Marketing"]);
    assert.equal((await admin.post("/equipe/mover-equipe/", { equipe: cac, alvo: marketing, modo: "depois" }, FETCH)).status, 204);
    arvore = arvoreDeEquipes(await listarEquipes(app.banco));
    assert.deepEqual(arvore.map((e) => e.nome), ["Financeiro", "Marketing", "CAC"]);
    assert.equal((await admin.post("/equipe/mover-equipe/", { equipe: financeiro, alvo: cac, modo: "antes" }, FETCH)).status, 204);
    arvore = arvoreDeEquipes(await listarEquipes(app.banco));
    assert.deepEqual(arvore.map((e) => e.nome), ["Marketing", "Financeiro", "CAC"]);
    // Para a raiz (sem alvo) e com equipe inexistente.
    assert.equal((await admin.post("/equipe/mover-equipe/", { equipe: cac, alvo: "", modo: "dentro" }, FETCH)).status, 204);
    assert.equal((await admin.post("/equipe/mover-equipe/", { equipe: 99999, alvo: "", modo: "dentro" }, FETCH)).status, 404);
    // Quem nao administra nao move.
    await ana.get("/equipe/?ver=empresa");
    assert.equal((await ana.post("/equipe/mover-equipe/", { equipe: cac, alvo: financeiro, modo: "dentro" }, FETCH)).status, 403);
    await assert.rejects(moverEquipe(app.banco, { equipe: cac, alvo: cac, modo: "dentro" }), (e) => e.status === 409);
    // Excluir a equipe de cima sobe as filhas um nivel e devolve o que era dela a toda a empresa.
    await admin.post("/equipe/mover-equipe/", { equipe: cac, alvo: financeiro, modo: "dentro" }, FETCH);
    await admin.get(`/administracao/equipes/${financeiro}/excluir/`);
    assert.equal((await admin.post(`/administracao/equipes/${financeiro}/excluir/`)).status, 302);
    arvore = arvoreDeEquipes(await listarEquipes(app.banco));
    assert.ok(arvore.some((e) => e.id === cac));
    assert.equal((await app.banco.um("SELECT equipe_id FROM core_projeto WHERE id = ?", [projetoFin])).equipe_id, null);
  });

  test("o formulario da equipe oferece a equipe de cima, sem a propria nem as de baixo", async () => {
    const f = (await admin.get(`/administracao/equipes/${marketing}/editar/`)).texto;
    assert.ok(f.includes('name="pai"'));
    assert.ok(!/name="pai"[\s\S]*?<option value="\d+"[^>]*>Marketing</.test(f.split('name="pai"')[1].split("</select>")[0]));
  });
});

describe("paleta de cores", () => {
  test("criar uma cor em hexadecimal; ela entra nos campos de cor e o CSS da classe vai em toda tela", async () => {
    await admin.get("/cadastro/cor/novo/");
    assert.equal((await admin.post("/cadastro/cor/novo/", { nome: "Vermelho Zen", hex: "ff1234" })).status, 200, "sem o # nao vale");
    assert.equal((await admin.post("/cadastro/cor/novo/", { nome: "Vermelho Zen", hex: "#ff1234" })).status, 302);
    const cor = await app.banco.um("SELECT * FROM core_cor WHERE nome = 'Vermelho Zen'");
    assert.equal(cor.hex, "#FF1234");
    const t = (await ana.get("/equipe/")).texto;
    assert.ok(t.includes(`.cor-p${cor.id}{--eq:#FF1234;`), "o <style> da paleta");
    const f = (await admin.get(`/administracao/equipes/${marketing}/editar/`)).texto;
    assert.ok(f.includes(`class="paleta-opcao cor-p${cor.id}"`) && f.includes(`value="p${cor.id}"`), "a cor criada vira uma bolinha no campo cor da equipe");
    assert.ok(f.includes("Vermelho Zen (#FF1234)"), "o rotulo da cor");
    assert.ok(f.includes('value="personalizada"') && f.includes('type="color" name="cor_personalizada"'), "a bolinha de outra cor");
    const r = await admin.post(`/administracao/equipes/${marketing}/editar/`, { nome: "Marketing", cor: `p${cor.id}`, descricao: "", lider: "", pai: "", membros: [] });
    assert.equal(r.status, 302);
    assert.equal((await app.banco.um("SELECT cor FROM core_equipe WHERE id = ?", [marketing])).cor, `p${cor.id}`);
    assert.ok((await admin.get("/administracao/?secao=configuracoes")).texto.includes(`class="paleta-cor cor-p${cor.id}"`), "a paleta na Administracao");
    // Uma etapa da esteira e um quadro tambem usam a cor (os outros campos com paleta).
    const etapa = await app.banco.um("SELECT id FROM core_etapa WHERE projeto_id = ? ORDER BY posicao LIMIT 1", [projetoMkt]);
    await app.banco.executar("UPDATE core_etapa SET cor = ? WHERE id = ?", [`p${cor.id}`, etapa.id]);
    await app.banco.executar("UPDATE core_projeto SET cor = ? WHERE id = ?", [`p${cor.id}`, projetoMkt]);
    // Excluir a cor devolve tudo o que a usava a cor padrao de cada campo.
    await admin.get(`/cadastro/cor/${cor.id}/excluir/`);
    assert.equal((await admin.post(`/cadastro/cor/${cor.id}/excluir/`)).status, 302);
    assert.equal((await app.banco.um("SELECT cor FROM core_equipe WHERE id = ?", [marketing])).cor, "azul");
    assert.equal((await app.banco.um("SELECT cor FROM core_etapa WHERE id = ?", [etapa.id])).cor, "azul", "a etapa da esteira volta ao azul");
    assert.equal((await app.banco.um("SELECT cor FROM core_projeto WHERE id = ?", [projetoMkt])).cor, "azul");
    assert.ok(!(await ana.get("/equipe/")).texto.includes(`.cor-p${cor.id}{`), "o CSS some com a cor");
  });

  test("a bolinha 'outra cor' cria a cor na paleta ao salvar e a reaproveita na segunda vez", async () => {
    await admin.get(`/administracao/equipes/${marketing}/editar/`);
    const r = await admin.post(`/administracao/equipes/${marketing}/editar/`, { nome: "Marketing", cor: "personalizada", cor_personalizada: "#00aa55", descricao: "", lider: "", pai: "", membros: [] });
    assert.equal(r.status, 302);
    const cor = await app.banco.um("SELECT * FROM core_cor WHERE hex = '#00AA55'");
    assert.ok(cor, "a cor nasceu na paleta");
    assert.equal(cor.nome, "#00AA55");
    assert.equal((await app.banco.um("SELECT cor FROM core_equipe WHERE id = ?", [marketing])).cor, `p${cor.id}`);
    assert.ok((await ana.get("/equipe/")).texto.includes(`.cor-p${cor.id}{--eq:#00AA55;`));
    // De novo com o mesmo hexadecimal: nao duplica.
    const r2 = await admin.post(`/administracao/equipes/${marketing}/editar/`, { nome: "Marketing", cor: "personalizada", cor_personalizada: "#00AA55", descricao: "", lider: "", pai: "", membros: [] });
    assert.equal(r2.status, 302);
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_cor WHERE hex = '#00AA55'")).n, 1);
    // Hexadecimal invalido: erro no campo, nada gravado.
    const ruim = await admin.post(`/administracao/equipes/${marketing}/editar/`, { nome: "Marketing", cor: "personalizada", cor_personalizada: "verde", descricao: "", lider: "", pai: "", membros: [] });
    assert.equal(ruim.status, 200);
    assert.ok(ruim.texto.includes("Escolha uma cor na bolinha"));
  });
});
