// Busca, filtros e paginação de pessoas na Administração usam os dados reais da
// pessoa e da conta. Ter duas equipes não pode repetir alguém na tabela.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { salvarEquipe } from "../backend/dominio/equipes.js";
import { conferirSenha } from "../backend/dominio/senhas.js";
import * as repo from "../backend/dominio/repositorio.js";
import { subir } from "./apoio-web.js";

let app, admin, dono, editor, leitor;
const pessoas = new Map();
const FOTO = "equipe/2026/11/camila.png";
const NOME_COM_HTML = 'Olívia <script>alert("x")</script>';
const TOTAL = 15;

function secao(texto) {
  const achado = /<section\b(?=[^>]*\bid="pessoas-acessos")[^>]*>([\s\S]*?)<\/section>/.exec(texto);
  assert.ok(achado, "a tabela tem uma seção própria, preservada pelos links de paginação");
  return achado[1];
}

function linhasDe(texto) {
  return [...secao(texto).matchAll(/<tr\b[^>]*\bdata-pessoa="(\d+)"[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((m) => ({ id: Number(m[1]), html: m[2] }));
}

const idsDe = (texto) => linhasDe(texto).map((l) => l.id);
const ordenar = (ids) => [...ids].sort((a, b) => a - b);
const textoVisivel = (texto) => texto.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const decodificarAtributo = (texto) => texto.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

function resumoDe(texto) {
  const achado = /<p\b[^>]*class="[^"]*\busuarios-resumo\b[^"]*"[^>]*>([\s\S]*?)<\/p>/.exec(secao(texto));
  assert.ok(achado, "a lista informa a quantidade de pessoas e páginas");
  return textoVisivel(achado[1]);
}

function campoEscondido(texto, nome) {
  const input = new RegExp(`<input\\b(?=[^>]*\\bname="${nome}")(?=[^>]*\\bvalue="([^"]*)")[^>]*>`).exec(texto);
  assert.ok(input, `campo ${nome} presente no formulário`);
  return decodificarAtributo(input[1]);
}

function linkDaAcao(linha, id, acao) {
  const link = [...linha.matchAll(/href="([^"]+)"/g)]
    .map((m) => decodificarAtributo(m[1]))
    .find((href) => href.startsWith(`/administracao/${id}/${acao}/`));
  assert.ok(link, `ação ${acao} disponível para a pessoa`);
  return link;
}

function selecionado(texto, nome) {
  const select = new RegExp(`<select\\b(?=[^>]*\\bname="${nome}")[^>]*>([\\s\\S]*?)<\\/select>`).exec(secao(texto));
  assert.ok(select, `filtro ${nome} disponível sem JavaScript`);
  const option = /<option\b(?=[^>]*\bselected(?:\s|=|>))(?=[^>]*\bvalue="([^"]*)")[^>]*>/.exec(select[1]);
  assert.ok(option, `${nome} informa a seleção atual`);
  return option[1];
}

async function lista(consulta = "", quem = admin) {
  const resposta = await quem.get(`/administracao/${consulta ? `?${consulta}` : ""}`);
  assert.equal(resposta.status, 200);
  return resposta.texto;
}

async function comConta(login, nome, grupo, extra = {}) {
  const conta = await app.criarConta(login, grupo, { pessoa: nome, ...extra });
  const pessoa = await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [conta]);
  pessoas.set(login, { id: pessoa.id, conta });
  return pessoa.id;
}

before(async () => {
  app = await subir({ equipeAutomatica: false });
  await comConta("admin", "Adélia Administradora", "Administracao");
  await comConta("dono", "Bruno Socorro", null, { superusuario: true });
  const camila = await comConta("avila.login", "Camila Ávila", "Marketing", { email: "relatorios+camila@zen.test" });
  const bloqueado = await comConta("diego", "Diego Barros", "Marketing");
  const inativo = await comConta("elisa", "Elisa Duarte", "Diretoria");
  for (const nome of ["Fábio Freela", "Gabriela Melo", "Helena Alves", "Iara Dias", "Jonas Lima", "Karina Santos", "Luís Costa", "Marta Rocha", "Nara Pereira", NOME_COM_HTML]) {
    const id = await repo.inserir(app.banco, "responsavel", { nome, area: "Apoio", ativo: true });
    pessoas.set(nome, { id, conta: null });
  }
  await app.banco.executar("UPDATE core_responsavel SET area = ?, foto = ? WHERE id = ?", ["Estratégia e Criação", FOTO, camila]);
  await app.banco.executar("UPDATE auth_user SET date_joined = ? WHERE id = ?", ["2026-08-18 12:00:00.000000", pessoas.get("avila.login").conta]);
  await app.banco.executar("UPDATE auth_user SET is_active = 0 WHERE id = ?", [pessoas.get("diego").conta]);
  await app.banco.executar("UPDATE core_responsavel SET ativo = 0 WHERE id = ?", [inativo]);
  await salvarEquipe(app.banco, { nome: "Relações Públicas", cor: "azul", lider: camila, membros: [camila, pessoas.get("Fábio Freela").id] });
  await salvarEquipe(app.banco, { nome: "Conteúdo", cor: "verde", lider: camila, membros: [camila, bloqueado] });
  [admin, dono, editor, leitor] = await Promise.all(["admin", "dono", "avila.login", "elisa"].map(async (login) => {
    const navegador = app.navegador();
    await navegador.entrar(login);
    return navegador;
  }));
});
after(() => app?.encerrar());

test("mostra seis pessoas por página e percorre a lista completa sem duplicar membros de várias equipes", async () => {
  const primeira = await lista();
  assert.equal(selecionado(primeira, "situacao"), "todos");
  assert.equal(selecionado(primeira, "por_pagina"), "6");
  assert.equal(linhasDe(primeira).length, 6);
  assert.match(resumoDe(primeira), /1\s*[–-]\s*6 de 15 pessoas.*3 páginas/);

  const segunda = await lista("pagina=2");
  const terceira = await lista("pagina=3");
  assert.equal(linhasDe(segunda).length, 6);
  assert.equal(linhasDe(terceira).length, 3);
  const ids = [...idsDe(primeira), ...idsDe(segunda), ...idsDe(terceira)];
  assert.equal(new Set(ids).size, TOTAL);
  assert.deepEqual(ordenar(ids), ordenar([...pessoas.values()].map((p) => p.id)));
  assert.deepEqual(idsDe(await lista()), idsDe(primeira), "reabrir a página preserva a ordem");
});

test("a quantidade por página e o limite da última página respeitam o resultado filtrado", async () => {
  assert.equal(linhasDe(await lista("por_pagina=10")).length, 10);
  assert.equal(linhasDe(await lista("por_pagina=10&pagina=2")).length, 5);
  assert.equal(linhasDe(await lista("por_pagina=20")).length, TOTAL);
  assert.equal(linhasDe(await lista("por_pagina=50")).length, TOTAL);
  const ultima = await lista("pagina=999999");
  assert.equal(linhasDe(ultima).length, 3);
  assert.match(resumoDe(ultima), /13\s*[–-]\s*15 de 15 pessoas.*3 páginas/);
  const filtrada = await lista("q=camila&pagina=999999");
  assert.deepEqual(idsDe(filtrada), [pessoas.get("avila.login").id]);
});

test("busca nome, login, e-mail, área e setor sem distinguir maiúsculas e acentos", async () => {
  const camila = pessoas.get("avila.login").id;
  for (const busca of ["CAMILA AVILA", "AVILA.LOGIN", "RELATORIOS+CAMILA@ZEN.TEST", "estrategia e criacao"]) {
    assert.deepEqual(idsDe(await lista(`q=${encodeURIComponent(busca)}`)), [camila], busca);
  }
  assert.deepEqual(
    ordenar(idsDe(await lista("q=RELACOES%20PUBLICAS"))),
    ordenar([camila, pessoas.get("Fábio Freela").id]),
    "o setor encontra líder e membro, uma vez cada",
  );
  assert.deepEqual(
    ordenar(idsDe(await lista("q=marketing&por_pagina=50"))),
    ordenar([camila, pessoas.get("diego").id]),
    "a busca também encontra o grupo de acesso",
  );
});

test("combina busca com situação, incluindo pessoas sem acesso e diferenciando bloqueio de inatividade", async () => {
  const ativos = idsDe(await lista("situacao=ativos&por_pagina=50"));
  assert.equal(ativos.length, TOTAL - 2);
  assert.ok(ativos.includes(pessoas.get("Fábio Freela").id), "pessoa ativa sem conta continua visível");
  assert.ok(!ativos.includes(pessoas.get("diego").id));
  assert.ok(!ativos.includes(pessoas.get("elisa").id));
  assert.deepEqual(idsDe(await lista("situacao=bloqueados")), [pessoas.get("diego").id]);
  assert.deepEqual(idsDe(await lista("situacao=inativos")), [pessoas.get("elisa").id]);
  const semAcesso = idsDe(await lista("situacao=sem_acesso&por_pagina=50"));
  assert.equal(semAcesso.length, 10);
  assert.ok(!semAcesso.includes(pessoas.get("diego").id), "conta bloqueada ainda é uma conta vinculada");
  assert.deepEqual(idsDe(await lista("q=diego&situacao=ativos")), []);
  assert.deepEqual(idsDe(await lista("q=diego&situacao=bloqueados")), [pessoas.get("diego").id]);
});

test("paginação mantém a busca, situação e quantidade por página nos links", async () => {
  const texto = await lista("q=%20a%20&situacao=ativos&por_pagina=6");
  const nav = /<nav\b(?=[^>]*class="[^"]*\busuarios-paginacao\b)[^>]*>([\s\S]*?)<\/nav>/.exec(secao(texto));
  assert.ok(nav);
  const links = [...nav[1].matchAll(/href="([^"]+)"/g)].map((m) => new URL(decodificarAtributo(m[1]), app.base));
  assert.ok(links.some((u) => u.searchParams.get("pagina") === "2"), "há uma segunda página");
  for (const link of links) {
    assert.equal(link.pathname, "/administracao/");
    assert.equal(link.searchParams.get("q"), "a", "a busca é normalizada e preservada");
    assert.equal(link.searchParams.get("situacao"), "ativos");
    assert.equal(link.searchParams.get("por_pagina"), "6");
    assert.equal(link.hash, "#pessoas-acessos");
  }
});

test("foto ou iniciais aparecem à esquerda do nome, com perfil, setores, e-mail e registro reais", async () => {
  const camila = linhasDe(await lista("q=avila.login"))[0].html;
  assert.match(camila, new RegExp(`src="/media/${FOTO}"`));
  assert.ok(camila.indexOf("usuarios-avatar") < camila.indexOf("usuarios-nome"));
  assert.match(camila, /aria-label="Editar foto de Camila Ávila"/);
  assert.match(camila, /Editor/);
  assert.match(camila, /Relações Públicas/);
  assert.match(camila, /Conteúdo/);
  assert.match(camila, /\+1/);
  assert.match(camila, /relatorios\+camila@zen\.test/);
  assert.match(camila, /18\/08\/2026/);

  const freela = linhasDe(await lista("q=Fabio Freela"))[0].html;
  assert.match(freela, /usuarios-iniciais[^>]*>\s*FF\s*</);
  assert.ok(freela.indexOf("usuarios-avatar") < freela.indexOf("usuarios-nome"));
  assert.match(freela, /sem acesso/i);
  assert.doesNotMatch(freela, /mailto:|\d{2}\/\d{2}\/\d{4}/, "sem conta, não se inventa e-mail ou data de registro");
});

test("busca sem resultados apresenta uma lista vazia sem esconder os filtros", async () => {
  const texto = await lista("q=pessoa-que-nao-existe&situacao=ativos&pagina=99");
  assert.deepEqual(idsDe(texto), []);
  assert.match(resumoDe(texto), /0 pessoas/);
  assert.equal(selecionado(texto, "situacao"), "ativos");
  assert.match(secao(texto), /name="q"[^>]*value="pessoa-que-nao-existe"/);
});

test("parâmetros inválidos e repetidos voltam a valores seguros sem quebrar a lista", async () => {
  const padrao = idsDe(await lista());
  for (const consulta of [
    "situacao=inventada&por_pagina=1000000&pagina=-1",
    "por_pagina=0&pagina=1.5",
    "por_pagina=6.5&pagina=1e3",
    "por_pagina=6x&pagina=99999999999999999999999999",
    "q=camila&q=diego&situacao=ativos&situacao=bloqueados&por_pagina=50&por_pagina=20&pagina=2&pagina=3",
  ]) {
    const texto = await lista(consulta);
    assert.deepEqual(idsDe(texto), padrao, consulta);
    assert.equal(selecionado(texto, "situacao"), "todos");
    assert.equal(selecionado(texto, "por_pagina"), "6");
  }
});

test("busca e nomes com HTML são escapados no formulário e na tabela", async () => {
  const consulta = '<script>alert("x")</script>';
  const texto = await lista(`q=${encodeURIComponent(consulta)}`);
  assert.deepEqual(idsDe(texto), [pessoas.get(NOME_COM_HTML).id]);
  assert.doesNotMatch(secao(texto), /<script>|<img[^>]+onerror=/i);
  assert.match(secao(texto), /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
});

test("a lista continua exclusiva da Administração e protege as ações próprias e de superusuário", async () => {
  for (const quem of [editor, leitor]) {
    assert.equal((await quem.get("/administracao/?q=camila&por_pagina=50")).status, 403);
  }
  assert.equal((await app.navegador().get("/administracao/?q=camila")).status, 302);
  const eu = pessoas.get("admin").id;
  const propria = linhasDe(await lista("q=admin"))[0].html;
  assert.ok(propria.includes(`/administracao/${eu}/editar/`));
  assert.ok(propria.includes("/contas/senha/"));
  assert.ok(!propria.includes(`/administracao/${eu}/senha/`), "a própria senha pede confirmação da atual");
  assert.ok(!propria.includes(`/administracao/${eu}/acesso/`));
  assert.ok(!propria.includes(`/administracao/${eu}/excluir/`));

  const camila = pessoas.get("avila.login").id;
  const outra = linhasDe(await lista("q=avila.login"))[0].html;
  assert.equal(new URL(linkDaAcao(outra, camila, "senha"), app.base).pathname, `/administracao/${camila}/senha/`);
  assert.ok(!outra.includes("/contas/senha/"), "a ação da outra pessoa redefine a conta selecionada");

  const superId = pessoas.get("dono").id;
  const socorro = linhasDe(await lista("q=Bruno Socorro"))[0].html;
  assert.match(socorro, /conta de socorro/);
  assert.ok(!socorro.includes(`/administracao/${superId}/`));
  const paraSuper = linhasDe(await lista("q=admin", dono))[0].html;
  assert.equal(new URL(linkDaAcao(paraSuper, eu, "senha"), app.base).pathname, `/administracao/${eu}/senha/`);
  assert.ok(paraSuper.includes(`/administracao/${eu}/acesso/`));
  assert.ok(paraSuper.includes(`/administracao/${eu}/excluir/`));

  const propriaSuper = linhasDe(await lista("q=Bruno Socorro", dono))[0].html;
  assert.ok(propriaSuper.includes("/contas/senha/"));
  assert.ok(!propriaSuper.includes(`/administracao/${superId}/senha/`));
});

test("editar, bloquear e excluir devolvem aos filtros e à página de onde a ação foi aberta", async () => {
  const id = await repo.inserir(app.banco, "responsavel", { nome: "Zélia Temporária", area: "Apoio", ativo: true });
  const paginada = await lista("q=a&situacao=sem_acesso&por_pagina=6&pagina=2");
  const linha = linhasDe(paginada).find((p) => p.id === id)?.html;
  assert.ok(linha, "a pessoa está na segunda página do filtro");
  const editar = linkDaAcao(linha, id, "editar");
  const volta = new URL(editar, app.base).searchParams.get("next");
  assert.equal(volta, "/administracao/?secao=pessoas&q=a&situacao=sem_acesso&por_pagina=6&pagina=2#pessoas-acessos");
  const formulario = await admin.get(editar);
  assert.equal(formulario.status, 200);
  assert.equal(campoEscondido(formulario.texto, "next"), volta);
  assert.ok(formulario.texto.includes(`href="${volta.replace(/&/g, "&amp;")}"`), "Cancelar também preserva a busca");
  const salvo = await admin.post(editar, {
    nome: "Zélia Temporária", area: "Apoio revisado", ativo: "on", usuario: "", nivel: "", next: campoEscondido(formulario.texto, "next"),
  });
  assert.equal(salvo.status, 302);
  assert.equal(salvo.local, volta);
  assert.equal((await repo.obter(app.banco, "responsavel", id)).area, "Apoio revisado");

  const diego = pessoas.get("diego");
  const comConta = linhasDe(await lista("q=a&situacao=todos&por_pagina=6&pagina=1"))
    .find((p) => p.id === diego.id)?.html;
  assert.ok(comConta);
  const bloqueio = new RegExp(`<form\\b(?=[^>]*action="/administracao/${diego.id}/acesso/")[^>]*>([\\s\\S]*?)<\\/form>`).exec(comConta);
  assert.ok(bloqueio);
  const voltaDoBloqueio = campoEscondido(bloqueio[1], "next");
  assert.equal(voltaDoBloqueio, "/administracao/?secao=pessoas&q=a&situacao=todos&por_pagina=6&pagina=1#pessoas-acessos");
  for (const ativo of [1, 0]) {
    const r = await admin.post(`/administracao/${diego.id}/acesso/`, { next: voltaDoBloqueio });
    assert.equal(r.status, 302);
    assert.equal(r.local, voltaDoBloqueio);
    assert.equal((await app.banco.um("SELECT is_active FROM auth_user WHERE id = ?", [diego.conta])).is_active, ativo);
  }

  // O link de confirmação guarda next na própria URL, como no fluxo sem JavaScript.
  const excluir = linkDaAcao(linha, id, "excluir");
  const confirmacao = await admin.get(excluir);
  assert.equal(confirmacao.status, 200);
  assert.ok(confirmacao.texto.includes(`href="${volta.replace(/&/g, "&amp;")}"`));
  const excluido = await admin.post(excluir);
  assert.equal(excluido.status, 302);
  assert.equal(excluido.local, volta);
  assert.equal(await repo.obter(app.banco, "responsavel", id), undefined);
});

test("next externo não redireciona para outro site ao editar, bloquear ou excluir", async () => {
  const id = await repo.inserir(app.banco, "responsavel", { nome: "Pessoa temporária externa", area: "Apoio", ativo: true });
  const externo = "https://externo.example/coletar";
  const editar = `/administracao/${id}/editar/?next=${encodeURIComponent(externo)}`;
  const formulario = await admin.get(editar);
  assert.equal(formulario.status, 200);
  assert.equal(campoEscondido(formulario.texto, "next"), "");
  assert.ok(formulario.texto.includes('href="/administracao/">Cancelar</a>'));
  const salvo = await admin.post(editar, {
    nome: "Pessoa temporária externa", area: "Apoio", ativo: "on", usuario: "", nivel: "", next: externo,
  });
  assert.equal(salvo.status, 302);
  assert.equal(salvo.local, "/administracao/");

  const diego = pessoas.get("diego");
  for (const next of [externo, "//externo.example/coletar"]) {
    const bloqueado = await admin.post(`/administracao/${diego.id}/acesso/`, { next });
    assert.equal(bloqueado.status, 302);
    assert.equal(bloqueado.local, "/administracao/");
  }
  assert.equal((await app.banco.um("SELECT is_active FROM auth_user WHERE id = ?", [diego.conta])).is_active, 0);

  const excluir = `/administracao/${id}/excluir/?next=${encodeURIComponent(externo)}`;
  const confirmacao = await admin.get(excluir);
  assert.equal(confirmacao.status, 200);
  assert.ok(confirmacao.texto.includes('href="/administracao/">Cancelar</a>'));
  const excluido = await admin.post(excluir, { next: externo });
  assert.equal(excluido.status, 302);
  assert.equal(excluido.local, "/administracao/");
  assert.equal(await repo.obter(app.banco, "responsavel", id), undefined);
});

test("redefinir senha preserva os filtros do menu, do formulário e do retorno", async () => {
  const diego = pessoas.get("diego");
  const linha = linhasDe(await lista("q=diego&situacao=bloqueados&por_pagina=10&pagina=1"))[0].html;
  const senha = linkDaAcao(linha, diego.id, "senha");
  const volta = new URL(senha, app.base).searchParams.get("next");
  assert.equal(volta, "/administracao/?secao=pessoas&q=diego&situacao=bloqueados&por_pagina=10&pagina=1#pessoas-acessos");

  const formulario = await admin.get(senha);
  assert.equal(formulario.status, 200);
  assert.equal(campoEscondido(formulario.texto, "next"), volta);
  assert.ok(formulario.texto.includes(`href="${volta.replace(/&/g, "&amp;")}"`), "Cancelar mantém os filtros");
  const nova = "Chave-Redefinida-No-Menu-2026!";
  const salvo = await admin.post(senha, { senha: nova, repetir: nova, next: campoEscondido(formulario.texto, "next") });
  assert.equal(salvo.status, 302);
  assert.equal(salvo.local, volta);
  const conta = await app.banco.um("SELECT password, is_active FROM auth_user WHERE id = ?", [diego.conta]);
  assert.ok(await conferirSenha(nova, conta.password));
  assert.equal(conta.is_active, 0, "redefinir a senha não libera uma conta bloqueada");
  const retorno = await admin.get(salvo.local);
  assert.equal(retorno.status, 200);
  assert.deepEqual(idsDe(retorno.texto), [diego.id]);
  assert.equal(selecionado(retorno.texto, "situacao"), "bloqueados");
  assert.equal(selecionado(retorno.texto, "por_pagina"), "10");
});

test("redefinir senha recusa next externo no formulário e depois de salvar", async () => {
  const diego = pessoas.get("diego");
  const nova = "Chave-De-Retorno-Seguro-2026!";
  for (const next of ["https://externo.example/coletar", "//externo.example/coletar"]) {
    const senha = `/administracao/${diego.id}/senha/?next=${encodeURIComponent(next)}`;
    const formulario = await admin.get(senha);
    assert.equal(formulario.status, 200);
    assert.equal(campoEscondido(formulario.texto, "next"), "");
    assert.ok(formulario.texto.includes('href="/administracao/">Cancelar</a>'));
    const salvo = await admin.post(senha, { senha: nova, repetir: nova, next });
    assert.equal(salvo.status, 302);
    assert.equal(salvo.local, "/administracao/");
  }
  assert.ok(await conferirSenha(nova, (await app.banco.um("SELECT password FROM auth_user WHERE id = ?", [diego.conta])).password));
});
